import React, { useState, useEffect, useMemo } from 'react';
import {
  GoogleSheetsConfig,
  SyncLogEntry,
  PendingSyncItem,
  WaterWeeklyReading,
  WaterDailyReading,
  ElectricityPostpaidReading,
  ElectricityPrepaidToken,
  AppUser,
  SpreadsheetSyncLayout,
  MeterDefinition,
  SharedWorkspaceLinkState,
} from '../types';
import {
  parseSpreadsheetId,
  getSheetsConfig,
  saveSheetsConfig,
  getSyncLogs,
  clearSyncLogs,
  getPendingQueue,
  fetchSpreadsheetMetadata,
  pushAllLocalRecordsToSheet,
  disconnectSpreadsheet,
  buildMeterTableGroups,
  DEFAULT_METER_TAB_TITLES,
  DEFAULT_SUMMARY_SHEET_NAME,
  APPS_SCRIPT_BRIDGE_TEMPLATE,
  isValidAppsScriptBridgeUrl,
  flushPendingSyncQueue,
} from '../utils/googleSheetsSync';
import {
  triggerSingleStepGoogleLink,
  triggerGoogleSignIn,
  triggerDirectGisSignIn,
  googleSignOut,
  setManualAccessToken,
  isRunningInIframe,
  isGisLoaded,
  getFullBrowserTabUrl,
  OAUTH_CONFIG_INFO,
} from '../utils/googleAuth';
import {
  isCurrentAuthOwner,
  saveSharedWorkspaceConfigToCloud,
} from '../utils/firebaseDb';
import { GoogleSignInButton } from './GoogleSignInButton';
import {
  FileSpreadsheet,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  ExternalLink,
  Trash2,
  ArrowUpRight,
  ShieldCheck,
  Check,
  Copy,
  Clock,
  Layers,
  ToggleLeft,
  ToggleRight,
  KeyRound,
  Info,
  Link2,
  Unlink,
  Zap,
  Edit2,
  Table2,
  LayoutGrid,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  X,
  Globe,
  Terminal,
} from 'lucide-react';

interface GoogleSheetsSettingsProps {
  currentUser: AppUser | null;
  accessToken: string | null;
  sharedWorkspace: SharedWorkspaceLinkState | null;
  meters: MeterDefinition[];
  onAuthSuccess: (user: AppUser, token: string) => void | Promise<void>;
  onSignOut: () => void;
  onWorkspaceConfigUpdated?: () => void;
  weeklyWater: WaterWeeklyReading[];
  dailyWater: WaterDailyReading[];
  postpaidPower: ElectricityPostpaidReading[];
  prepaidTokens: ElectricityPrepaidToken[];
  onTriggerSyncLogsRefresh?: () => void;
}

export const GoogleSheetsSettings: React.FC<GoogleSheetsSettingsProps> = ({
  currentUser,
  accessToken,
  sharedWorkspace,
  meters,
  onAuthSuccess,
  onSignOut,
  onWorkspaceConfigUpdated,
  weeklyWater,
  dailyWater,
  postpaidPower,
  prepaidTokens,
}) => {
  const [config, setConfig] = useState<GoogleSheetsConfig>(getSheetsConfig);
  const [sheetInput, setSheetInput] = useState<string>(
    config.spreadsheetUrl || config.spreadsheetId || ''
  );
  const [bridgeUrlInput, setBridgeUrlInput] = useState<string>(
    config.appsScriptBridgeUrl || ''
  );
  const [showBridgeSetup, setShowBridgeSetup] = useState<boolean>(false);
  const [bridgeFeedback, setBridgeFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [copiedBridgeScript, setCopiedBridgeScript] = useState<boolean>(false);
  const [isVerifying, setIsVerifying] = useState<boolean>(false);
  const [availableTabs, setAvailableTabs] = useState<string[]>([]);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [verifySuccess, setVerifySuccess] = useState<string | null>(null);

  const isOwner = isCurrentAuthOwner(currentUser);
  const isGoogleAccountLinked = Boolean(
    currentUser || sharedWorkspace?.isGoogleLinked
  );
  const effectiveAccountName =
    currentUser?.displayName ||
    sharedWorkspace?.linkedAccountName ||
    'Farm Coordinator Google Account';
  const effectivePhotoUrl =
    currentUser?.photoURL || sharedWorkspace?.linkedAccountPhotoUrl || null;

  // Sync state
  const [isSyncingAll, setIsSyncingAll] = useState<boolean>(false);
  const [syncProgress, setSyncProgress] = useState<{
    text: string;
    current: number;
    total: number;
  } | null>(null);
  const [syncResult, setSyncResult] = useState<{
    total: number;
    inserted: number;
    updated: number;
    tablesSynced?: number;
    durationSeconds?: number;
  } | null>(null);
  const [pushError, setPushError] = useState<string | null>(null);
  const [pushSuccess, setPushSuccess] = useState<string | null>(null);
  const [showPushConfirm, setShowPushConfirm] = useState<boolean>(false);
  const [showMeterTabEditor, setShowMeterTabEditor] = useState<boolean>(true);

  // Spreadsheet edit toggle state
  const [isChangingSpreadsheet, setIsChangingSpreadsheet] = useState<boolean>(false);

  // Logs & Pending
  const [logs, setLogs] = useState<SyncLogEntry[]>(getSyncLogs);
  const [pendingQueue, setPendingQueue] = useState<PendingSyncItem[]>(getPendingQueue);
  const [isLoggingIn, setIsLoggingIn] = useState<boolean>(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loginErrorCode, setLoginErrorCode] = useState<string | null>(null);
  const [copiedDomain, setCopiedDomain] = useState<boolean>(false);

  // Manual Token Input State
  const [showManualToken, setShowManualToken] = useState<boolean>(false);
  const [manualTokenInput, setManualTokenInput] = useState<string>('');
  const [isApplyingToken, setIsApplyingToken] = useState<boolean>(false);

  // Refresh logs on mount and after actions
  const refreshLogsAndQueue = () => {
    setLogs(getSyncLogs());
    setPendingQueue(getPendingQueue());
  };

  useEffect(() => {
    refreshLogsAndQueue();
  }, []);

  // Keep local state synchronized whenever Firestore sharedWorkspace updates
  useEffect(() => {
    if (!sharedWorkspace) return;
    const latest = getSheetsConfig();
    setConfig(latest);
    if (!isChangingSpreadsheet) {
      setSheetInput(latest.spreadsheetUrl || latest.spreadsheetId || '');
    }
    setBridgeUrlInput(latest.appsScriptBridgeUrl || '');
  }, [sharedWorkspace]);

  // Helper to persist config locally and push to Firestore when Owner is active
  const syncConfigEverywhere = async (
    updatedConfig: GoogleSheetsConfig,
    options?: { isGoogleLinked?: boolean }
  ) => {
    saveSheetsConfig(updatedConfig);
    setConfig(updatedConfig);
    onWorkspaceConfigUpdated?.();

    if (isCurrentAuthOwner(currentUser)) {
      try {
        await saveSharedWorkspaceConfigToCloud({
          isGoogleLinked:
            options?.isGoogleLinked ?? isGoogleAccountLinked,
          linkedAccountName:
            currentUser?.displayName ||
            sharedWorkspace?.linkedAccountName ||
            'Farm Coordinator',
          linkedAccountPhotoUrl:
            currentUser?.photoURL ||
            sharedWorkspace?.linkedAccountPhotoUrl ||
            undefined,
          linkedAt: sharedWorkspace?.linkedAt || Date.now(),
          linkedEmail: currentUser?.email || undefined,
          sheetsConfig: updatedConfig,
        });
      } catch (err) {
        console.warn('Cloud workspace sync warning:', err);
      }
    }
  };

  // When access token changes, if we have a spreadsheet ID, test metadata
  useEffect(() => {
    if (accessToken && config.spreadsheetId) {
      handleVerifySpreadsheet(config.spreadsheetId, false);
    }
  }, [accessToken, config.spreadsheetId]);

  // Handle Single-Step Google Account Link
  const handleLogin = (forceConsent = false) => {
    setIsLoggingIn(true);
    setLoginError(null);
    setLoginErrorCode(null);
    triggerSingleStepGoogleLink(
      async (user, token) => {
        setIsLoggingIn(false);
        setVerifyError(null);
        setPushError(null);
        await onAuthSuccess(user, token);
        setVerifySuccess(
          isCurrentAuthOwner(user)
            ? 'Google account linked globally across all devices & staff logins.'
            : 'Google account linked with Google Sheets access.'
        );
        if (config.spreadsheetId) {
          handleVerifySpreadsheet(config.spreadsheetId, false, token);
        } else if (parseSpreadsheetId(sheetInput)) {
          handleVerifySpreadsheet(sheetInput, true, token);
        }
      },
      (err) => {
        setIsLoggingIn(false);
        console.error(err);
        setLoginErrorCode(err.code || null);
        setLoginError(err.message || 'Failed to authenticate with Google');
      },
      forceConsent
    );
  };

  // Handle Direct GIS OAuth Popup (bypasses Firebase cross-origin iframe cookie handshake)
  const handleDirectGisLogin = () => {
    setIsLoggingIn(true);
    setLoginError(null);
    setLoginErrorCode(null);
    triggerDirectGisSignIn(
      async (user, token) => {
        setIsLoggingIn(false);
        setVerifyError(null);
        setPushError(null);
        await onAuthSuccess(user, token);
        setVerifySuccess(
          isCurrentAuthOwner(user)
            ? 'Connected via Direct Google OAuth & saved globally across sessions.'
            : 'Connected to Google Account with Google Sheets permission'
        );
        if (config.spreadsheetId) {
          handleVerifySpreadsheet(config.spreadsheetId, false, token);
        } else if (parseSpreadsheetId(sheetInput)) {
          handleVerifySpreadsheet(sheetInput, true, token);
        }
      },
      (err) => {
        setIsLoggingIn(false);
        console.error(err);
        setLoginErrorCode(err.code || null);
        setLoginError(err.message || 'Direct Google OAuth could not be completed');
      }
    );
  };

  // Handle Manual Token Submission
  const handleApplyManualToken = async () => {
    if (!manualTokenInput.trim()) return;
    setIsApplyingToken(true);
    setLoginError(null);
    setLoginErrorCode(null);
    try {
      const cleanToken = manualTokenInput.trim();
      const user = await setManualAccessToken(cleanToken);
      setVerifyError(null);
      setPushError(null);
      await onAuthSuccess(user, cleanToken);
      setVerifySuccess('Connected with Access Token successfully');
      setShowManualToken(false);
      setManualTokenInput('');
      if (config.spreadsheetId) {
        handleVerifySpreadsheet(config.spreadsheetId, false, cleanToken);
      } else if (parseSpreadsheetId(sheetInput)) {
        handleVerifySpreadsheet(sheetInput, true, cleanToken);
      }
    } catch (err: any) {
      setLoginErrorCode(err?.code || null);
      setLoginError(`Invalid Access Token: ${err.message || 'Verification failed'}`);
    } finally {
      setIsApplyingToken(false);
    }
  };

  // Handle Google Disconnect - unlinks globally when Owner clicks Disconnect
  const handleDisconnect = async () => {
    if (isCurrentAuthOwner(currentUser)) {
      try {
        await saveSharedWorkspaceConfigToCloud({
          isGoogleLinked: false,
          linkedAccountName: sharedWorkspace?.linkedAccountName,
          linkedAccountPhotoUrl: sharedWorkspace?.linkedAccountPhotoUrl,
          linkedAt: sharedWorkspace?.linkedAt,
          sheetsConfig: config,
        });
      } catch (err) {
        console.warn('Failed to clear cloud workspace link:', err);
      }
    }
    await googleSignOut();
    onSignOut();
    setVerifySuccess(null);
    setVerifyError(null);
    setPushSuccess(null);
    setPushError(null);
  };

  // Handle Spreadsheet Disconnect - unlinks globally when Owner clicks Disconnect
  const handleDisconnectSpreadsheet = async () => {
    const reset = disconnectSpreadsheet();
    setConfig(reset);
    setSheetInput('');
    setBridgeUrlInput('');
    setIsChangingSpreadsheet(false);
    await syncConfigEverywhere(reset);
    setVerifySuccess('Spreadsheet unlinked across all sessions.');
    setVerifyError(null);
    setPushSuccess(null);
    setPushError(null);
  };

  // Verify and Fetch Sheet Tabs
  const handleVerifySpreadsheet = async (
    targetInput?: string,
    showFeedback = true,
    tokenOverride?: string
  ) => {
    const rawInput = targetInput ?? sheetInput;
    const parsedId = parseSpreadsheetId(rawInput);
    if (!parsedId) {
      if (showFeedback) setVerifyError('Please enter a valid Google Spreadsheet ID or URL');
      return;
    }

    const token = tokenOverride || accessToken;
    if (!token) {
      if (showFeedback) setVerifyError('Please sign in / re-authorize with Google first to verify sheet access');
      return;
    }

    setIsVerifying(true);
    setVerifyError(null);
    if (showFeedback) setVerifySuccess(null);

    try {
      const meta = await fetchSpreadsheetMetadata(parsedId, token);
      setAvailableTabs(meta.sheetTabs);
      const updatedConfig: GoogleSheetsConfig = {
        ...config,
        spreadsheetId: parsedId,
        spreadsheetUrl: rawInput.startsWith('http')
          ? rawInput
          : `https://docs.google.com/spreadsheets/d/${parsedId}/edit`,
        spreadsheetTitle: meta.title,
        lastSyncStatus: 'idle',
      };
      await syncConfigEverywhere(updatedConfig, { isGoogleLinked: true });
      setIsChangingSpreadsheet(false);
      if (showFeedback) {
        setVerifySuccess(
          `Linked: "${meta.title}" (${meta.sheetTabs.length} worksheets detected). Stays linked for all users until disconnected.`
        );
      }
    } catch (err: any) {
      console.error(err);
      setVerifyError(
        err.message || 'Unable to access spreadsheet. Ensure you have Edit permissions.'
      );
    } finally {
      setIsVerifying(false);
    }
  };

  // Handle Auto-Sync Toggle
  const handleToggleAutoSync = () => {
    const updated: GoogleSheetsConfig = {
      ...config,
      autoSyncEnabled: !config.autoSyncEnabled,
    };
    syncConfigEverywhere(updated);
  };

  // Handle Worksheet Mapping Change
  const handleWorksheetChange = (
    category: keyof GoogleSheetsConfig['worksheets'],
    tabName: string
  ) => {
    const updated: GoogleSheetsConfig = {
      ...config,
      worksheets: {
        ...config.worksheets,
        [category]: tabName,
      },
    };
    syncConfigEverywhere(updated);
  };

  // Handle Sync Layout Mode Change
  const handleLayoutChange = (syncLayout: SpreadsheetSyncLayout) => {
    const updated: GoogleSheetsConfig = {
      ...config,
      syncLayout,
    };
    syncConfigEverywhere(updated);
  };

  const handleSummarySheetChange = (summarySheetName: string) => {
    const updated: GoogleSheetsConfig = {
      ...config,
      summarySheetName,
    };
    syncConfigEverywhere(updated);
  };

  const handleToggleIncludeEmpty = () => {
    const updated: GoogleSheetsConfig = {
      ...config,
      includeEmptyMeters: !config.includeEmptyMeters,
    };
    syncConfigEverywhere(updated);
  };

  const handleMeterTabChange = (meterId: string, tabTitle: string) => {
    const updated: GoogleSheetsConfig = {
      ...config,
      meterWorksheets: {
        ...DEFAULT_METER_TAB_TITLES,
        ...(config.meterWorksheets || {}),
        [meterId]: tabTitle,
      },
    };
    syncConfigEverywhere(updated);
  };

  const handleResetDefaultMeterTabs = () => {
    const dynamicMap: Record<string, string> = { ...DEFAULT_METER_TAB_TITLES };
    meters.forEach((m) => {
      if (!dynamicMap[m.id]) dynamicMap[m.id] = m.name;
    });
    const updated: GoogleSheetsConfig = {
      ...config,
      summarySheetName: DEFAULT_SUMMARY_SHEET_NAME,
      meterWorksheets: dynamicMap,
    };
    syncConfigEverywhere(updated);
  };

  const handleSaveBridgeUrl = async () => {
    setBridgeFeedback(null);
    const trimmed = bridgeUrlInput.trim();
    if (trimmed && !isValidAppsScriptBridgeUrl(trimmed)) {
      setBridgeFeedback({
        type: 'error',
        message: 'Bridge URL must start with https://script.google.com/...',
      });
      return;
    }

    const updated: GoogleSheetsConfig = {
      ...config,
      appsScriptBridgeUrl: trimmed,
    };
    await syncConfigEverywhere(updated);

    if (trimmed) {
      const flushRes = await flushPendingSyncQueue(updated, accessToken);
      refreshLogsAndQueue();
      setBridgeFeedback({
        type: 'success',
        message:
          flushRes.synced > 0
            ? `Shared Sheet Bridge active & synced ${flushRes.synced} queued reading(s).`
            : 'Shared Sheet Bridge saved across all devices.',
      });
    } else {
      setBridgeFeedback({
        type: 'success',
        message: 'Shared Sheet Bridge URL cleared.',
      });
    }
  };

  const activeLayout: SpreadsheetSyncLayout = config.syncLayout || 'per_meter_tabs';

  const activeMeterGroups = useMemo(
    () =>
      buildMeterTableGroups(
        weeklyWater,
        dailyWater,
        postpaidPower,
        prepaidTokens,
        config,
        Boolean(config.includeEmptyMeters)
      ),
    [weeklyWater, dailyWater, postpaidPower, prepaidTokens, config, meters]
  );

  // Validate and open explicit push confirmation dialog
  const handleRequestPushAll = () => {
    setPushError(null);
    setPushSuccess(null);

    if (!accessToken) {
      setPushError('Please connect your Google Account in Step 1 to send records.');
      return;
    }
    if (!config.spreadsheetId) {
      setPushError('Please link a Google Spreadsheet in Step 2 to send records.');
      return;
    }

    const totalRecords =
      weeklyWater.length +
      dailyWater.length +
      postpaidPower.length +
      prepaidTokens.length;

    if (totalRecords === 0) {
      setPushError('No records available in the local database to synchronize.');
      return;
    }

    setShowPushConfirm(true);
  };

  // Trigger Instant Bulk Push after explicit confirmation
  const handleConfirmPushAll = async () => {
    setShowPushConfirm(false);
    setPushError(null);
    setPushSuccess(null);

    if (!accessToken || !config.spreadsheetId) return;

    setIsSyncingAll(true);
    setSyncResult(null);
    try {
      const result = await pushAllLocalRecordsToSheet(
        weeklyWater,
        dailyWater,
        postpaidPower,
        prepaidTokens,
        config,
        accessToken,
        (progressText, current, total) => {
          setSyncProgress({ text: progressText, current, total });
        }
      );
      setSyncResult({
        total: result.totalSynced,
        inserted: result.inserted,
        updated: result.updated,
        tablesSynced: result.tablesSynced,
        durationSeconds: result.durationSeconds,
      });
      setPushSuccess(
        `Synced ${result.totalSynced} readings across ${result.tablesSynced} dedicated meter table(s) in "${config.spreadsheetTitle || 'Spreadsheet'}" (${result.durationSeconds}s).`
      );
      refreshLogsAndQueue();
      setConfig(getSheetsConfig());
    } catch (err: any) {
      setPushError(`Synchronization failed: ${err.message}`);
    } finally {
      setIsSyncingAll(false);
      setSyncProgress(null);
    }
  };

  const totalLocalRecords =
    weeklyWater.length +
    dailyWater.length +
    postpaidPower.length +
    prepaidTokens.length;
  const isFirebaseUnauthorizedDomain =
    loginErrorCode === 'auth/unauthorized-domain' ||
    /unauthorized[-_ ]?domain|not authorized in firebase/i.test(loginError || '');
  const isInsufficientScopes =
    loginErrorCode === 'auth/insufficient-scopes' ||
    /insufficient.*scope/i.test(loginError || '');
  const isVerifyInsufficientScopes = /insufficient.*scope/i.test(verifyError || '');
  const isPushInsufficientScopes = /insufficient.*scope/i.test(pushError || '');

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-12">
      {/* Header Banner */}
      <div className="bg-white dark:bg-slate-900 rounded-xl p-6 border border-slate-200 dark:border-slate-800 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="p-2.5 bg-emerald-50 dark:bg-emerald-950/80 text-emerald-600 dark:text-emerald-400 rounded-lg">
              <FileSpreadsheet className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                Google Sheets Real-Time Synchronization
                <span className="text-xs px-2 py-0.5 rounded-full font-semibold bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-300">
                  Automated Integration
                </span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Automatically stream all water meter readings, KPLC postpaid electricity logs, and prepaid token purchases into your master Google Spreadsheet.
              </p>
            </div>
          </div>
        </div>

        {/* Global Connection Status Pill & Dedicated Window Link */}
        <div className="flex flex-wrap items-center gap-2.5">
          <a
            href={getFullBrowserTabUrl('google_sheets')}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold border border-slate-200 dark:border-slate-700 transition-colors"
            title="Open in a full browser tab to avoid iframe cookie and popup blocking"
          >
            <ExternalLink className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>Open in Full Browser Tab</span>
          </a>

          {isGoogleAccountLinked && config.spreadsheetId ? (
            <div className="flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-emerald-50 dark:bg-emerald-950/80 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs font-bold">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <span>Always-On Integration Active</span>
            </div>
          ) : (
            <div className="flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-amber-50 dark:bg-amber-950/80 border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 text-xs font-semibold">
              <span className="w-2 h-2 rounded-full bg-amber-500" />
              <span>Setup Required</span>
            </div>
          )}
        </div>
      </div>

      {/* Grid: Account Auth & Spreadsheet Connection */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Step 1: Google Account Connection (Permanently Linked Across Users Until Disconnected) */}
        <div className="bg-white dark:bg-slate-900 rounded-xl p-6 border border-slate-200 dark:border-slate-800 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <div className="w-6 h-6 rounded-full bg-emerald-100 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300 flex items-center justify-center font-bold text-xs">
                  1
                </div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Google Account Authorization
                </h3>
              </div>
              {isGoogleAccountLinked ? (
                <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1 bg-emerald-50 dark:bg-emerald-950/60 px-2 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-800">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Linked Across Users
                </span>
              ) : (
                <span className="text-[11px] font-semibold text-amber-600 dark:text-amber-400 flex items-center gap-1 bg-amber-50 dark:bg-amber-950/60 px-2 py-0.5 rounded-full border border-amber-200 dark:border-amber-800">
                  <AlertCircle className="w-3.5 h-3.5" /> Not Connected
                </span>
              )}
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-400 mt-3 leading-relaxed">
              Once connected by the owner, this link stays <strong className="text-slate-800 dark:text-slate-200 font-semibold">active across all logins, browsers, and staff devices</strong> until explicitly disconnected.
            </p>

            {isGoogleAccountLinked ? (
              <div className="mt-4 p-4 rounded-xl bg-gradient-to-br from-emerald-50/70 to-slate-50 dark:from-emerald-950/30 dark:to-slate-800/60 border border-emerald-200/80 dark:border-emerald-800/80 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 overflow-hidden">
                    {effectivePhotoUrl ? (
                      <img
                        src={effectivePhotoUrl}
                        alt={effectiveAccountName}
                        className="w-11 h-11 rounded-full border-2 border-emerald-500/40 shrink-0"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <div className="w-11 h-11 rounded-full bg-emerald-600 text-white flex items-center justify-center font-bold text-base shadow-xs shrink-0">
                        {effectiveAccountName.charAt(0).toUpperCase() || 'G'}
                      </div>
                    )}
                    <div className="overflow-hidden">
                      <div className="text-xs font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5 truncate">
                        <span>{effectiveAccountName}</span>
                        <span className="px-1.5 py-0.2 rounded text-[10px] font-mono bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-300 font-semibold">
                          {sharedWorkspace?.isGoogleLinked ? 'Shared Link' : 'Active'}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-600 dark:text-slate-400 font-mono truncate">
                        {currentUser?.email
                          ? currentUser.email
                          : 'Connected automatically via farm workspace link'}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleLogin(false)}
                      disabled={isLoggingIn}
                      className="px-2.5 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 rounded-lg border border-emerald-200 dark:border-emerald-800 transition-colors flex items-center gap-1 disabled:opacity-50"
                      title={
                        currentUser
                          ? 'Refresh Google Sheets API Token'
                          : 'Sign in as Owner to run direct bulk pushes or edit settings'
                      }
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isLoggingIn ? 'animate-spin' : ''}`} />
                      <span>{currentUser ? 'Re-authorize' : 'Owner Sign-In'}</span>
                    </button>
                    {isOwner && (
                      <button
                        onClick={handleDisconnect}
                        className="px-2.5 py-1.5 text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/60 rounded-lg border border-red-200 dark:border-red-900/60 transition-colors flex items-center gap-1 shrink-0"
                        title="Disconnect Global Google Account Link"
                      >
                        <Unlink className="w-3.5 h-3.5" />
                        <span>Disconnect</span>
                      </button>
                    )}
                    {currentUser && !isOwner && (
                      <button
                        onClick={handleDisconnect}
                        className="px-2.5 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700 transition-colors flex items-center gap-1 shrink-0"
                        title="Sign out local browser session (keeps shared farm link active)"
                      >
                        <Unlink className="w-3.5 h-3.5" />
                        <span>Sign Out</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="text-[11px] text-emerald-700 dark:text-emerald-300/90 flex items-center gap-1.5 pt-2 border-t border-emerald-200/60 dark:border-emerald-900/40">
                  <Globe className="w-3.5 h-3.5 shrink-0 text-emerald-600" />
                  <span>
                    {currentUser
                      ? isOwner
                        ? 'Permanent owner link active across all devices & users until disconnected.'
                        : 'Session active. Farm workspace remains linked automatically.'
                      : 'Loaded already connected to the farm Google account — staff do not need to log in.'}
                  </span>
                </div>
              </div>
            ) : (
              <div className="mt-5 space-y-3">
                <GoogleSignInButton
                  onClick={() => handleLogin(false)}
                  isLoading={isLoggingIn}
                  className="w-full"
                  label="Link Google Account (1-Step)"
                />

                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setShowManualToken(!showManualToken)}
                    className="text-slate-500 hover:text-emerald-600 dark:hover:text-emerald-400 flex items-center gap-1 transition-colors font-medium"
                  >
                    <KeyRound className="w-3 h-3" />
                    <span>
                      {showManualToken
                        ? 'Hide access token'
                        : 'Paste Access Token'}
                    </span>
                  </button>

                  {isRunningInIframe() && (
                    <a
                      href={getFullBrowserTabUrl('google_sheets')}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-emerald-700 dark:text-emerald-400 hover:underline inline-flex items-center gap-1 font-medium"
                    >
                      <ExternalLink className="w-3 h-3" />
                      <span>Open in Full Browser Tab</span>
                    </a>
                  )}
                </div>

                {showManualToken && (
                    <div className="mt-2.5 p-3 rounded-lg bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 space-y-2">
                      <div className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                        Paste a Google OAuth Access Token with Google Sheets permission, or generate one in Google OAuth Playground:
                      </div>
                      <a
                        href="https://developers.google.com/oauthplayground/?scope=https://www.googleapis.com/auth/spreadsheets%20https://www.googleapis.com/auth/userinfo.email%20https://www.googleapis.com/auth/userinfo.profile"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
                      >
                        <ExternalLink className="w-3 h-3" />
                        <span>Open Google OAuth Playground (Sheets Scope Pre-selected)</span>
                      </a>
                      <div className="flex gap-2">
                        <input
                          type="password"
                          value={manualTokenInput}
                          onChange={(e) => setManualTokenInput(e.target.value)}
                          placeholder="ya29.a0AcM6..."
                          className="flex-1 px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded text-slate-800 dark:text-slate-200 focus:outline-hidden focus:ring-2 focus:ring-emerald-500/30"
                        />
                        <button
                          type="button"
                          onClick={handleApplyManualToken}
                          disabled={isApplyingToken || !manualTokenInput.trim()}
                          className="px-3 py-1.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded transition-colors disabled:opacity-50"
                        >
                          {isApplyingToken ? 'Applying...' : 'Apply Token'}
                        </button>
                      </div>
                    </div>
                  )}
              </div>
            )}

            {loginError && (
              <div className="mt-3 p-3 rounded-lg bg-amber-50 dark:bg-amber-950/70 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200 text-xs space-y-2.5">
                <div className="flex items-start gap-1.5 font-medium">
                  <AlertCircle className="w-4 h-4 shrink-0 text-amber-600 mt-0.5" />
                  <div className="min-w-0 flex-1">
                    <div className="font-bold">
                      {isInsufficientScopes
                        ? 'Google Sheets permission was not granted'
                        : isFirebaseUnauthorizedDomain
                        ? 'Domain is not authorized in Firebase Authentication'
                        : 'Sign-in could not be completed'}
                    </div>
                    <div className="text-[11px] text-amber-800 dark:text-amber-200 mt-1 leading-relaxed break-words">
                      {loginError}
                    </div>
                    {isFirebaseUnauthorizedDomain && (
                      <div className="mt-2 flex items-center gap-2">
                        <code className="flex-1 break-all rounded bg-amber-100 dark:bg-amber-900/50 px-2 py-1.5 font-mono text-[11px] text-amber-950 dark:text-amber-100">
                          {window.location.hostname}
                        </code>
                        <button
                          type="button"
                          onClick={() => {
                            if (typeof navigator !== 'undefined' && navigator.clipboard) {
                              navigator.clipboard.writeText(window.location.hostname).then(() => {
                                setCopiedDomain(true);
                                setTimeout(() => setCopiedDomain(false), 2000);
                              }).catch(() => {});
                            }
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-amber-100 hover:bg-amber-200 dark:bg-amber-900/60 dark:hover:bg-amber-900 text-amber-900 dark:text-amber-100 text-[11px] font-semibold border border-amber-300 dark:border-amber-700 shrink-0 transition-colors"
                          title="Copy domain name"
                        >
                          {copiedDomain ? (
                            <>
                              <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" />
                              <span>Copy</span>
                            </>
                          )}
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                <div className="pt-1 flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={() => handleLogin(isInsufficientScopes)}
                    disabled={isLoggingIn}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg shadow-xs transition-colors disabled:opacity-60"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isLoggingIn ? 'animate-spin' : ''}`} />
                    <span>
                      {isInsufficientScopes
                        ? 'Grant Google Sheets Permission'
                        : 'Retry Link Google Account'}
                    </span>
                  </button>

                  {isRunningInIframe() && isGisLoaded() && (
                    <button
                      type="button"
                      onClick={() =>
                        triggerGoogleSignIn(
                          async (user, token) => {
                            setIsLoggingIn(false);
                            await onAuthSuccess(user, token);
                          },
                          (err) => {
                            setIsLoggingIn(false);
                            setLoginErrorCode(err.code || null);
                            setLoginError(err.message || 'Sign-in failed');
                          },
                          false
                        )
                      }
                      disabled={isLoggingIn}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-950 dark:text-amber-100 bg-white dark:bg-slate-800 hover:bg-amber-100/60 dark:hover:bg-slate-700 rounded-lg border border-amber-300 dark:border-amber-700 transition-colors disabled:opacity-60"
                    >
                      <span>Try Alternate Firebase Popup</span>
                    </button>
                  )}

                  {!isRunningInIframe() && isGisLoaded() && (
                    <button
                      type="button"
                      onClick={handleDirectGisLogin}
                      disabled={isLoggingIn}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-950 dark:text-amber-100 bg-white dark:bg-slate-800 hover:bg-amber-100/60 dark:hover:bg-slate-700 rounded-lg border border-amber-300 dark:border-amber-700 transition-colors disabled:opacity-60"
                    >
                      <span>Try Direct Google OAuth</span>
                    </button>
                  )}

                  {isFirebaseUnauthorizedDomain ? (
                    <a
                      href={`https://console.firebase.google.com/project/${OAUTH_CONFIG_INFO.projectId}/authentication/settings`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-900 dark:text-amber-100 bg-amber-100/80 hover:bg-amber-200/80 dark:bg-amber-900/50 dark:hover:bg-amber-900 rounded-lg border border-amber-300 dark:border-amber-700 transition-colors"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Open Firebase Authorized Domains Settings</span>
                    </a>
                  ) : (
                    <a
                      href={getFullBrowserTabUrl('google_sheets')}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-900 dark:text-amber-100 bg-amber-100/80 hover:bg-amber-200/80 dark:bg-amber-900/50 dark:hover:bg-amber-900 rounded-lg border border-amber-300 dark:border-amber-700 transition-colors"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Open App in Full Browser Tab to Link</span>
                    </a>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-400 flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
            <span>Encrypted OAuth 2.0 · Session stays active until explicitly disconnected</span>
          </div>
        </div>

        {/* Step 2: Spreadsheet Connection (Permanently Linked Until Disconnected) */}
        <div className="bg-white dark:bg-slate-900 rounded-xl p-6 border border-slate-200 dark:border-slate-800 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <div className="w-6 h-6 rounded-full bg-emerald-100 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300 flex items-center justify-center font-bold text-xs">
                  2
                </div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Target Google Spreadsheet
                </h3>
              </div>
              {config.spreadsheetId ? (
                <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1 bg-emerald-50 dark:bg-emerald-950/60 px-2 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-800">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Linked Permanently
                </span>
              ) : (
                <span className="text-[11px] font-semibold text-amber-600 dark:text-amber-400 flex items-center gap-1 bg-amber-50 dark:bg-amber-950/60 px-2 py-0.5 rounded-full border border-amber-200 dark:border-amber-800">
                  <AlertCircle className="w-3.5 h-3.5" /> Not Linked
                </span>
              )}
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-400 mt-3 leading-relaxed">
              Designate your master Google Spreadsheet. This spreadsheet <strong className="text-slate-800 dark:text-slate-200 font-semibold">remains permanently linked</strong> until you click Disconnect or Change Spreadsheet.
            </p>

            {config.spreadsheetId && !isChangingSpreadsheet ? (
              <div className="mt-4 p-4 rounded-xl bg-gradient-to-br from-emerald-50/70 to-slate-50 dark:from-emerald-950/30 dark:to-slate-800/60 border border-emerald-200/80 dark:border-emerald-800/80 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1 overflow-hidden">
                    <div className="flex items-center gap-2">
                      <FileSpreadsheet className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                        {config.spreadsheetTitle || 'Master Farm Utility Ledger'}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 text-[11px] text-slate-500 font-mono">
                      <span>ID:</span>
                      <span className="bg-white dark:bg-slate-900 px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 truncate max-w-[210px]">
                        {config.spreadsheetId}
                      </span>
                    </div>
                  </div>
                  <a
                    href={
                      config.spreadsheetUrl ||
                      `https://docs.google.com/spreadsheets/d/${config.spreadsheetId}/edit`
                    }
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-100 dark:bg-emerald-950 hover:bg-emerald-200 dark:hover:bg-emerald-900 rounded-lg transition-colors shrink-0"
                  >
                    <span>Open Sheet</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>

                <div className="text-[11px] text-emerald-700 dark:text-emerald-300/90 flex items-center gap-1.5 pt-2 border-t border-emerald-200/60 dark:border-emerald-900/40">
                  <Check className="w-3.5 h-3.5 shrink-0 text-emerald-600" />
                  <span>Permanently linked target. All 4 utility categories sync automatically here.</span>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <button
                    onClick={() => {
                      setSheetInput(config.spreadsheetUrl || config.spreadsheetId);
                      setIsChangingSpreadsheet(true);
                    }}
                    className="px-2.5 py-1 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg border border-slate-300 dark:border-slate-700 transition-colors flex items-center gap-1"
                  >
                    <Edit2 className="w-3 h-3" />
                    <span>Change Spreadsheet</span>
                  </button>

                  <button
                    onClick={handleDisconnectSpreadsheet}
                    className="px-2.5 py-1 text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/60 rounded-lg border border-red-200 dark:border-red-900/60 transition-colors flex items-center gap-1"
                  >
                    <Unlink className="w-3 h-3" />
                    <span>Disconnect Spreadsheet</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-4 space-y-2.5">
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={sheetInput}
                    onChange={(e) => setSheetInput(e.target.value)}
                    placeholder="https://docs.google.com/spreadsheets/d/... or ID"
                    className="flex-1 px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-hidden focus:ring-2 focus:ring-emerald-500/30"
                  />
                  <button
                    onClick={() => handleVerifySpreadsheet()}
                    disabled={isVerifying || !sheetInput.trim()}
                    className="px-3.5 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors flex items-center gap-1.5 disabled:opacity-50 shadow-xs"
                  >
                    {isVerifying ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Link2 className="w-3.5 h-3.5" />
                    )}
                    <span>{isChangingSpreadsheet ? 'Update & Link' : 'Verify & Link'}</span>
                  </button>
                  {isChangingSpreadsheet && (
                    <button
                      onClick={() => setIsChangingSpreadsheet(false)}
                      className="px-2.5 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg border border-slate-300 dark:border-slate-700"
                    >
                      Cancel
                    </button>
                  )}
                </div>

                {verifySuccess && (
                  <div className="p-2.5 rounded bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-xs flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                    <span className="font-medium">{verifySuccess}</span>
                  </div>
                )}

                {verifyError && (
                  <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-xs space-y-2">
                    <div className="flex items-start gap-1.5">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <div className="space-y-1">
                        <div className="font-semibold">{verifyError}</div>
                        {isVerifyInsufficientScopes && (
                          <div className="text-[11px] text-red-700/90 dark:text-red-200/90 leading-relaxed">
                            Your current Google sign-in token does not include Google Sheets access. Re-authorize below and make sure to check the Google Sheets permission box on Google&apos;s consent screen.
                          </div>
                        )}
                      </div>
                    </div>
                    {isVerifyInsufficientScopes && (
                      <div className="flex flex-wrap gap-2 pt-0.5">
                        <button
                          type="button"
                          onClick={() => handleLogin(true)}
                          disabled={isLoggingIn}
                          className="px-3 py-1.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors inline-flex items-center gap-1.5 disabled:opacity-60"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${isLoggingIn ? 'animate-spin' : ''}`} />
                          <span>Grant Google Sheets Permission</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-400 flex items-center justify-between">
            <span>Spreadsheet ID: <span className="font-mono">{config.spreadsheetId ? `${config.spreadsheetId.substring(0, 12)}...` : 'None linked'}</span></span>
            {config.spreadsheetTitle && (
              <span className="font-semibold text-slate-700 dark:text-slate-300 truncate max-w-[200px]">
                {config.spreadsheetTitle}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Step 3: Per-Meter Table Architecture & Automation Switches */}
      <div className="bg-white dark:bg-slate-900 rounded-xl p-6 border border-slate-200 dark:border-slate-800 shadow-xs space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <div className="flex items-center gap-2">
              <div className="w-6 h-6 rounded-full bg-emerald-100 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300 flex items-center justify-center font-bold text-xs">
                3
              </div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Spreadsheet Table Organization &amp; Sync Controls
              </h3>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Choose how meter readings are structured in your Google Spreadsheet. By default, every meter gets its own dedicated worksheet table with live formula totals and frozen headers.
            </p>
          </div>

          {/* Auto-Sync Toggle */}
          <div className="flex items-center gap-3 bg-slate-50 dark:bg-slate-800/80 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 shrink-0">
            <button
              onClick={handleToggleAutoSync}
              className="flex items-center gap-2.5 cursor-pointer text-left"
            >
              {config.autoSyncEnabled ? (
                <ToggleRight className="w-7 h-7 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <ToggleLeft className="w-7 h-7 text-slate-400" />
              )}
              <div>
                <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  Automatic Real-time Sync
                </div>
                <div className="text-[10px] text-slate-500">
                  {config.autoSyncEnabled
                    ? 'Routes each reading to its meter table'
                    : 'Disabled (Manual push only)'}
                </div>
              </div>
            </button>
          </div>
        </div>

        {/* Spreadsheet Layout Mode Selector */}
        <div className="space-y-2.5">
          <div className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
            <LayoutGrid className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>Spreadsheet Table Layout Mode</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <button
              type="button"
              onClick={() => handleLayoutChange('per_meter_tabs')}
              className={`p-3.5 rounded-xl border text-left transition-all ${
                activeLayout === 'per_meter_tabs'
                  ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/40 ring-2 ring-emerald-500/20'
                  : 'border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/40 hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <Table2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>Own Tab &amp; Table Per Meter</span>
                </span>
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-900/70 text-emerald-800 dark:text-emerald-300">
                  Recommended
                </span>
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">
                Creates an Overview Summary tab plus a separate worksheet &amp; formatted table for every meter (in-place updates by Record ID).
              </p>
            </button>

            <button
              type="button"
              onClick={() => handleLayoutChange('category_stacked_tables')}
              className={`p-3.5 rounded-xl border text-left transition-all ${
                activeLayout === 'category_stacked_tables'
                  ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/40 ring-2 ring-emerald-500/20'
                  : 'border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/40 hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <Layers className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span>Category Tabs (Stacked Tables)</span>
                </span>
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">
                Keeps 4 utility category tabs, stacking each meter inside its own titled table block with per-meter totals.
              </p>
            </button>

            <button
              type="button"
              onClick={() => handleLayoutChange('category_tabs')}
              className={`p-3.5 rounded-xl border text-left transition-all ${
                activeLayout === 'category_tabs'
                  ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/40 ring-2 ring-emerald-500/20'
                  : 'border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/40 hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <FileSpreadsheet className="w-4 h-4 text-slate-500" />
                  <span>Category Tabs (Combined)</span>
                </span>
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">
                Combines all meters of the same utility category into 4 shared ledger worksheets.
              </p>
            </button>
          </div>
        </div>

        {/* Per-Meter Tables Preview & Custom Tab Names (for per_meter_tabs / stacked mode) */}
        {activeLayout !== 'category_tabs' && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/60 dark:bg-slate-800/30 p-4 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="text-xs font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <span>
                    {activeLayout === 'per_meter_tabs'
                      ? `Per-Meter Tables & Target Tabs (${activeMeterGroups.length} meter tables + 1 Summary tab)`
                      : `Meters Included in Stacked Tables (${activeMeterGroups.length} meter tables)`}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Each table contains only that meter&apos;s chronological readings, live total formulas, and frozen headers.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(config.includeEmptyMeters)}
                    onChange={handleToggleIncludeEmpty}
                    className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                  />
                  <span>Include meters with 0 readings</span>
                </label>

                {activeLayout === 'per_meter_tabs' && (
                  <button
                    type="button"
                    onClick={handleResetDefaultMeterTabs}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700 transition-colors"
                    title="Restore default Google Sheet tab names"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Reset Tab Names</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setShowMeterTabEditor(!showMeterTabEditor)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 rounded-lg border border-emerald-200 dark:border-emerald-800 transition-colors"
                >
                  {showMeterTabEditor ? (
                    <>
                      <ChevronUp className="w-3.5 h-3.5" />
                      <span>Hide Tables</span>
                    </>
                  ) : (
                    <>
                      <ChevronDown className="w-3.5 h-3.5" />
                      <span>Show Tables ({activeMeterGroups.length})</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {showMeterTabEditor && (
              <div className="space-y-3">
                {/* Summary Tab Name Input */}
                <div className="flex flex-col sm:flex-row sm:items-center gap-2 p-2.5 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/70">
                  <div className="text-[11px] font-bold text-emerald-900 dark:text-emerald-200 sm:w-56 shrink-0">
                    Master Directory Tab Name:
                  </div>
                  <input
                    type="text"
                    value={config.summarySheetName ?? DEFAULT_SUMMARY_SHEET_NAME}
                    onChange={(e) => handleSummarySheetChange(e.target.value)}
                    list="tab-suggestions"
                    className="flex-1 px-2.5 py-1 text-xs font-semibold bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700 rounded text-slate-800 dark:text-slate-200"
                  />
                  <span className="text-[10px] text-emerald-700 dark:text-emerald-300 font-medium shrink-0">
                    Lists all {activeMeterGroups.length} meter totals &amp; links
                  </span>
                </div>

                {/* Per-Meter Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {activeMeterGroups.map((group) => {
                    const badgeStyle =
                      group.category === 'water_weekly'
                        ? 'bg-blue-100 text-blue-800 dark:bg-blue-900/60 dark:text-blue-200'
                        : group.category === 'water_daily_special'
                        ? 'bg-teal-100 text-teal-800 dark:bg-teal-900/60 dark:text-teal-200'
                        : group.category === 'electricity_postpaid'
                        ? 'bg-purple-100 text-purple-800 dark:bg-purple-900/60 dark:text-purple-200'
                        : 'bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-200';

                    return (
                      <div
                        key={group.meter.id}
                        className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-1.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div
                              className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate"
                              title={group.meter.name}
                            >
                              {group.meter.name}
                            </div>
                            <div className="text-[10px] text-slate-500 font-mono truncate">
                              {group.meter.meterNumber
                                ? `No: ${group.meter.meterNumber}`
                                : group.meter.id}{' '}
                              · {group.totalConsumption.toLocaleString()} {group.meter.unit}
                            </div>
                          </div>
                          <span
                            className={`text-[10px] px-1.5 py-0.5 rounded font-mono font-semibold shrink-0 ${badgeStyle}`}
                          >
                            {group.records.length} rows
                          </span>
                        </div>

                        {activeLayout === 'per_meter_tabs' ? (
                          <div>
                            <label className="block text-[10px] text-slate-400 mb-0.5">
                              Dedicated Sheet Tab:
                            </label>
                            <input
                              type="text"
                              value={
                                config.meterWorksheets?.[group.meter.id] ??
                                group.tabTitle
                              }
                              onChange={(e) =>
                                handleMeterTabChange(group.meter.id, e.target.value)
                              }
                              list="tab-suggestions"
                              className="w-full px-2 py-1 text-[11px] font-semibold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded text-slate-800 dark:text-slate-200"
                            />
                          </div>
                        ) : (
                          <div className="text-[10px] text-slate-500 pt-0.5">
                            Table inside:{' '}
                            <span className="font-semibold text-slate-700 dark:text-slate-300">
                              {config.worksheets[group.category]}
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* 4 Category Tab Inputs (used in Stacked & Combined Category modes) */}
        {activeLayout !== 'per_meter_tabs' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Weekly Water */}
            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/60 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-blue-900 dark:text-blue-300">
                  Weekly Water
                </span>
                <span className="text-[10px] px-1.5 py-0.5 rounded font-mono bg-blue-100 dark:bg-blue-900 text-blue-800 dark:text-blue-200 font-semibold">
                  {weeklyWater.length} rows
                </span>
              </div>
              <div className="text-[11px] text-slate-500">Target Sheet Tab:</div>
              <input
                type="text"
                value={config.worksheets.water_weekly}
                onChange={(e) => handleWorksheetChange('water_weekly', e.target.value)}
                list="tab-suggestions"
                className="w-full px-2.5 py-1.5 text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded text-slate-800 dark:text-slate-200"
              />
            </div>

            {/* Special Daily Water */}
            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/60 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-teal-900 dark:text-teal-300">
                  Daily Water (TTA/WRA)
                </span>
                <span className="text-[10px] px-1.5 py-0.5 rounded font-mono bg-teal-100 dark:bg-teal-900 text-teal-800 dark:text-teal-200 font-semibold">
                  {dailyWater.length} rows
                </span>
              </div>
              <div className="text-[11px] text-slate-500">Target Sheet Tab:</div>
              <input
                type="text"
                value={config.worksheets.water_daily_special}
                onChange={(e) =>
                  handleWorksheetChange('water_daily_special', e.target.value)
                }
                list="tab-suggestions"
                className="w-full px-2.5 py-1.5 text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded text-slate-800 dark:text-slate-200"
              />
            </div>

            {/* Postpaid Power */}
            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/60 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-purple-900 dark:text-purple-300">
                  Postpaid Electricity
                </span>
                <span className="text-[10px] px-1.5 py-0.5 rounded font-mono bg-purple-100 dark:bg-purple-900 text-purple-800 dark:text-purple-200 font-semibold">
                  {postpaidPower.length} rows
                </span>
              </div>
              <div className="text-[11px] text-slate-500">Target Sheet Tab:</div>
              <input
                type="text"
                value={config.worksheets.electricity_postpaid}
                onChange={(e) =>
                  handleWorksheetChange('electricity_postpaid', e.target.value)
                }
                list="tab-suggestions"
                className="w-full px-2.5 py-1.5 text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded text-slate-800 dark:text-slate-200"
              />
            </div>

            {/* Prepaid Tokens */}
            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/60 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-amber-900 dark:text-amber-300">
                  Prepaid Tokens
                </span>
                <span className="text-[10px] px-1.5 py-0.5 rounded font-mono bg-amber-100 dark:bg-amber-900 text-amber-800 dark:text-amber-200 font-semibold">
                  {prepaidTokens.length} rows
                </span>
              </div>
              <div className="text-[11px] text-slate-500">Target Sheet Tab:</div>
              <input
                type="text"
                value={config.worksheets.electricity_prepaid}
                onChange={(e) =>
                  handleWorksheetChange('electricity_prepaid', e.target.value)
                }
                list="tab-suggestions"
                className="w-full px-2.5 py-1.5 text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded text-slate-800 dark:text-slate-200"
              />
            </div>
          </div>
        )}

        <datalist id="tab-suggestions">
          {availableTabs.map((tab) => (
            <option key={tab} value={tab} />
          ))}
        </datalist>

        {/* Manual Full Push Controls */}
        <div className="p-5 rounded-xl bg-gradient-to-r from-slate-50 via-emerald-50/20 to-slate-50 dark:from-slate-800/80 dark:via-emerald-950/20 dark:to-slate-800/80 border border-slate-200 dark:border-slate-700/80 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <div className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Zap className="w-4 h-4 text-emerald-600 fill-emerald-600 dark:text-emerald-400" />
                <span>Push All Meter Tables to Google Sheets</span>
                <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-300">
                  Batch Quota-Safe
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {activeLayout === 'per_meter_tabs'
                  ? `Pushes all ${totalLocalRecords} readings into ${activeMeterGroups.length} separate meter tabs + '${config.summarySheetName || DEFAULT_SUMMARY_SHEET_NAME}'. Existing rows are updated in-place by Record ID.`
                  : activeLayout === 'category_stacked_tables'
                  ? `Builds ${activeMeterGroups.length} separated meter tables inside your 4 category tabs + '${config.summarySheetName || DEFAULT_SUMMARY_SHEET_NAME}'.`
                  : `Concurrently streams all ${totalLocalRecords} records across 4 combined category tabs with zero duplicates.`}
              </p>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0">
              <button
                onClick={handleRequestPushAll}
                disabled={isSyncingAll}
                className={`px-5 py-2.5 text-xs font-bold text-white rounded-xl shadow-xs transition-all flex items-center justify-center gap-2.5 whitespace-nowrap ${
                  isSyncingAll
                    ? 'bg-emerald-700 cursor-wait'
                    : !isGoogleAccountLinked || !config.spreadsheetId
                    ? 'bg-emerald-600 hover:bg-emerald-700 opacity-90'
                    : 'bg-emerald-600 hover:bg-emerald-700 active:scale-[0.98]'
                }`}
                title="Review and push all meter tables to Google Sheets"
              >
                {isSyncingAll ? (
                  <RefreshCw className="w-4 h-4 animate-spin" />
                ) : (
                  <ArrowUpRight className="w-4 h-4 text-emerald-200" />
                )}
                <span className="text-sm">
                  {isSyncingAll
                    ? `Syncing (${syncProgress?.current || 0}/${syncProgress?.total || 5})...`
                    : `Push All ${totalLocalRecords} Readings (${activeMeterGroups.length} Tables)`}
                </span>
              </button>
            </div>
          </div>

          {/* Breakdown summary */}
          <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-200/60 dark:border-slate-700/60 text-[11px]">
            <span className="text-slate-500 font-semibold">Records to sync:</span>
            <span className="px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
              Weekly Water: {weeklyWater.length}
            </span>
            <span className="px-2 py-0.5 rounded bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800">
              Daily Water: {dailyWater.length}
            </span>
            <span className="px-2 py-0.5 rounded bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800">
              Postpaid Electricity: {postpaidPower.length}
            </span>
            <span className="px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
              Prepaid Tokens: {prepaidTokens.length}
            </span>
            <span className="ml-auto font-mono text-slate-400">
              Total: {totalLocalRecords} rows
            </span>
          </div>

          {/* Warning if steps not completed or OAuth refresh needed */}
          {(!isGoogleAccountLinked || !config.spreadsheetId) ? (
            <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/70 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200 text-xs flex items-center gap-2">
              <Info className="w-4 h-4 shrink-0 text-amber-600" />
              <span>
                Please ensure the Owner has connected the Google Account in Step 1 and linked the master Google Spreadsheet in Step 2 above to enable synchronization.
              </span>
            </div>
          ) : !accessToken ? (
            <div className="p-3 rounded-lg bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-xs flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Globe className="w-4 h-4 shrink-0 text-emerald-600" />
                <span>
                  {isValidAppsScriptBridgeUrl(config.appsScriptBridgeUrl || '')
                    ? 'Shared Sheet Bridge active — new readings from any staff browser sync live without logging in.'
                    : 'Workspace is linked! Staff entries queue automatically; click Re-authorize in Step 1 when running a manual bulk push.'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => handleLogin(false)}
                disabled={isLoggingIn}
                className="px-2.5 py-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 rounded-md border border-emerald-200 dark:border-emerald-800"
              >
                Authorize Bulk Push
              </button>
            </div>
          ) : null}

          {/* Always-On Staff Sync Bridge (Optional 1-Minute Setup for Zero-Login Staff Sync) */}
          <div className="pt-2 border-t border-slate-200/70 dark:border-slate-700/70">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setShowBridgeSetup(!showBridgeSetup)}
                className="text-xs font-semibold text-slate-700 dark:text-slate-300 hover:text-emerald-600 dark:hover:text-emerald-400 flex items-center gap-1.5"
              >
                <Terminal className="w-3.5 h-3.5 text-emerald-600" />
                <span>Always-On Staff Sync Bridge (Zero-Login Auto-Sync)</span>
                {isValidAppsScriptBridgeUrl(config.appsScriptBridgeUrl || '') && (
                  <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-300">
                    Active
                  </span>
                )}
                {showBridgeSetup ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
            </div>

            {showBridgeSetup && (
              <div className="mt-3 p-3.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-3 text-xs">
                <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                  Paste a Google Apps Script Web App URL deployed on your linked Spreadsheet (Extensions → Apps Script → Deploy as Web App executing as Owner, accessible to Anyone) so any farm staff member can push new readings straight to the sheet without signing into Google.
                </p>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(APPS_SCRIPT_BRIDGE_TEMPLATE).then(() => {
                        setCopiedBridgeScript(true);
                        setTimeout(() => setCopiedBridgeScript(false), 2000);
                      });
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-semibold border border-slate-200 dark:border-slate-700"
                  >
                    {copiedBridgeScript ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Copied Apps Script</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy Apps Script Code</span>
                      </>
                    )}
                  </button>
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="url"
                    value={bridgeUrlInput}
                    onChange={(e) => setBridgeUrlInput(e.target.value)}
                    placeholder="https://script.google.com/macros/s/.../exec"
                    className="flex-1 px-3 py-1.5 text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-hidden focus:ring-2 focus:ring-emerald-500/30"
                  />
                  <button
                    type="button"
                    onClick={handleSaveBridgeUrl}
                    className="px-3.5 py-1.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors shrink-0"
                  >
                    Save Bridge URL
                  </button>
                </div>

                {bridgeFeedback && (
                  <div
                    className={`p-2 rounded text-[11px] font-medium ${
                      bridgeFeedback.type === 'success'
                        ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                        : 'bg-red-50 dark:bg-red-950/60 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800'
                    }`}
                  >
                    {bridgeFeedback.message}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Explicit Confirmation Dialog before writing to Google Sheets */}
        {showPushConfirm && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl max-w-lg w-full overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400">
                    <Table2 className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      Confirm Spreadsheet Update
                    </h4>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Review the meter tables that will be updated in Google Sheets
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowPushConfirm(false)}
                  className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 space-y-4 text-xs">
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-1">
                  <div>
                    <span className="text-slate-500">Target Spreadsheet:</span>{' '}
                    <span className="font-bold text-slate-900 dark:text-slate-100">
                      {config.spreadsheetTitle || config.spreadsheetId}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">Organization:</span>{' '}
                    <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                      {activeLayout === 'per_meter_tabs'
                        ? `Own Tab & Table Per Meter (${activeMeterGroups.length} meter tabs + ${config.summarySheetName || DEFAULT_SUMMARY_SHEET_NAME})`
                        : activeLayout === 'category_stacked_tables'
                        ? `Category Tabs with ${activeMeterGroups.length} Separated Meter Tables`
                        : '4 Consolidated Category Tabs'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">Total Readings Affected:</span>{' '}
                    <span className="font-bold text-slate-900 dark:text-slate-100">
                      {totalLocalRecords} rows
                    </span>
                  </div>
                </div>

                {activeLayout !== 'category_tabs' && (
                  <div className="max-h-52 overflow-y-auto border border-slate-200 dark:border-slate-700 rounded-lg divide-y divide-slate-100 dark:divide-slate-800">
                    {activeMeterGroups.map((g) => (
                      <div
                        key={g.meter.id}
                        className="px-3 py-2 flex items-center justify-between gap-2 text-[11px]"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                            {g.meter.name}
                          </div>
                          <div className="text-[10px] text-slate-500 font-mono truncate">
                            Tab: {activeLayout === 'per_meter_tabs' ? g.tabTitle : config.worksheets[g.category]}
                          </div>
                        </div>
                        <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-mono font-semibold shrink-0">
                          {g.records.length} rows
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {activeLayout === 'category_stacked_tables' && (
                  <p className="text-[11px] text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 rounded-lg p-2.5">
                    Stacked Tables mode rebuilds the category tabs cleanly so each meter keeps its own separated table block.
                  </p>
                )}
              </div>

              <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-800/60 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowPushConfirm(false)}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmPushAll}
                  className="px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg shadow-xs transition-colors flex items-center gap-1.5"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Confirm &amp; Push All Tables</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Sync Progress Bar */}
        {syncProgress && (
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 space-y-2">
            <div className="flex justify-between items-center text-xs font-semibold text-slate-700 dark:text-slate-300">
              <span className="flex items-center gap-1.5">
                <RefreshCw className="w-3.5 h-3.5 animate-spin text-emerald-600" />
                {syncProgress.text}
              </span>
              <span className="font-mono text-emerald-600 dark:text-emerald-400">
                {Math.round((syncProgress.current / syncProgress.total) * 100)}%
              </span>
            </div>
            <div className="w-full bg-slate-200 dark:bg-slate-700 h-2.5 rounded-full overflow-hidden">
              <div
                className="bg-emerald-500 h-full transition-all duration-300"
                style={{
                  width: `${Math.min(100, Math.round((syncProgress.current / syncProgress.total) * 100))}%`,
                }}
              />
            </div>
          </div>
        )}

        {/* Push Success Feedback Banner */}
        {pushSuccess && (
          <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/80 border border-emerald-300 dark:border-emerald-700 text-emerald-900 dark:text-emerald-100 text-xs space-y-2.5 shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-start sm:items-center gap-2 font-bold text-sm text-emerald-900 dark:text-emerald-100">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5 sm:mt-0" />
                <span>{pushSuccess}</span>
              </div>
              {config.spreadsheetUrl && (
                <a
                  href={config.spreadsheetUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white dark:bg-slate-900 rounded-lg text-emerald-700 dark:text-emerald-300 font-bold border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-50 transition-colors shrink-0 shadow-xs"
                >
                  <span>Open in Google Sheets</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
            {syncResult && (
              <div className="flex flex-wrap items-center gap-3 text-[11px] text-emerald-800 dark:text-emerald-300 pt-2 border-t border-emerald-200/80 dark:border-emerald-800/60 font-medium">
                <span className="font-bold">Duration: {syncResult.durationSeconds}s</span>
                <span>•</span>
                <span>{syncResult.tablesSynced ?? activeMeterGroups.length} Meter Tables</span>
                <span>•</span>
                <span>{syncResult.inserted} New Rows Added</span>
                <span>•</span>
                <span>{syncResult.updated} Rows Updated In-Place</span>
                <span>•</span>
                <span>Zero Duplicates</span>
              </div>
            )}
          </div>
        )}

        {/* Push Error Feedback Banner */}
        {pushError && (
          <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/80 border border-red-300 dark:border-red-800 text-red-800 dark:text-red-200 text-xs flex items-start gap-3 shadow-xs">
            <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
            <div className="space-y-1.5">
              <div className="font-bold text-sm">Synchronization Failed</div>
              <div className="text-xs leading-relaxed">{pushError}</div>
              {isPushInsufficientScopes && (
                <div className="text-[11px] text-red-700 dark:text-red-200/90 leading-relaxed">
                  Re-authorize your Google account and check the Google Sheets permission box on Google&apos;s consent screen before retrying.
                </div>
              )}
              <div className="pt-1 flex flex-wrap gap-2">
                {isPushInsufficientScopes && (
                  <button
                    type="button"
                    onClick={() => handleLogin(true)}
                    disabled={isLoggingIn}
                    className="px-3 py-1 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors inline-flex items-center gap-1 disabled:opacity-60"
                  >
                    <RefreshCw className={`w-3 h-3 ${isLoggingIn ? 'animate-spin' : ''}`} />
                    <span>Grant Google Sheets Permission</span>
                  </button>
                )}
                <button
                  onClick={handleRequestPushAll}
                  className="px-3 py-1 text-xs font-bold text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors inline-flex items-center gap-1"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Retry Push</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Sync Audit History Log Table */}
      <div className="bg-white dark:bg-slate-900 rounded-xl p-6 border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-slate-500" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Synchronization Audit Log
            </h3>
            <span className="text-[11px] text-slate-400 font-mono">
              ({logs.length} logged events)
            </span>
          </div>

          {logs.length > 0 && (
            <button
              onClick={() => {
                clearSyncLogs();
                refreshLogsAndQueue();
              }}
              className="text-[11px] font-semibold text-slate-500 hover:text-red-600 dark:hover:text-red-400 flex items-center gap-1 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" /> Clear Log
            </button>
          )}
        </div>

        {logs.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
            No synchronization activity logged yet. Submitting or editing readings will automatically record events here.
          </div>
        ) : (
          <div>
            <div className="md:hidden px-3 py-1 bg-slate-50 dark:bg-slate-800/40 text-[11px] text-slate-500 border border-b-0 border-slate-200 dark:border-slate-800 rounded-t-lg flex items-center justify-between">
              <span>↔ Scroll sideways for log details</span>
              <span className="font-mono text-emerald-600 font-semibold">{logs.length} events</span>
            </div>
            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-b-lg md:rounded-lg w-full overscroll-x-contain">
              <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 uppercase tracking-wider text-[10px] font-semibold border-b border-slate-200 dark:border-slate-700">
                <tr>
                  <th className="py-2.5 px-3">Time</th>
                  <th className="py-2.5 px-3">Category</th>
                  <th className="py-2.5 px-3">Action</th>
                  <th className="py-2.5 px-3">Target Tab</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-slate-700 dark:text-slate-300">
                {logs.slice(0, 15).map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                    <td className="py-2 px-3 whitespace-nowrap text-slate-500 font-mono text-[11px]">
                      {new Date(log.timestamp).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </td>
                    <td className="py-2 px-3 font-semibold whitespace-nowrap capitalize">
                      {log.category.replace('_', ' ')}
                    </td>
                    <td className="py-2 px-3 whitespace-nowrap">
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                          log.action === 'insert'
                            ? 'bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                            : log.action === 'update'
                            ? 'bg-blue-50 dark:bg-blue-950 text-blue-700 dark:text-blue-300'
                            : 'bg-purple-50 dark:bg-purple-950 text-purple-700 dark:text-purple-300'
                        }`}
                      >
                        {log.action.toUpperCase()}
                      </span>
                    </td>
                    <td className="py-2 px-3 whitespace-nowrap font-medium text-slate-600 dark:text-slate-400">
                      {log.targetSheet}
                    </td>
                    <td className="py-2 px-3 whitespace-nowrap">
                      {log.status === 'success' ? (
                        <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold text-[11px]">
                          <Check className="w-3 h-3" /> Success
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-red-600 dark:text-red-400 font-semibold text-[11px]">
                          <AlertCircle className="w-3 h-3" /> Failed
                        </span>
                      )}
                    </td>
                    <td className="py-2 px-3 text-slate-600 dark:text-slate-400 text-[11px] truncate max-w-xs">
                      {log.details}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        )}
      </div>
    </div>
  );
};
