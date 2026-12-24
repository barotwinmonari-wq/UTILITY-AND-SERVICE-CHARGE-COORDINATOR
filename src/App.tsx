import React, { useState, useEffect, useCallback } from 'react';
import {
  Navbar,
  NavTab,
  SensorySubTab,
  EbikeSubTab,
} from './components/Navbar';
import { AnalyticsDashboard } from './components/AnalyticsDashboard';
import { UtilityAnalytics } from './components/UtilityAnalytics';
import { WaterWeeklySection } from './components/WaterWeeklySection';
import { WaterDailySection } from './components/WaterDailySection';
import { WaterBillingSection } from './components/WaterBillingSection';
import { ElectricityPostpaidSection } from './components/ElectricityPostpaidSection';
import { ElectricityPrepaidSection } from './components/ElectricityPrepaidSection';
import { MeterRegistryManager } from './components/MeterRegistryManager';
import { ReadingEntryModal } from './components/ReadingEntryModal';
import { GoogleSheetsSettings } from './components/GoogleSheetsSettings';
import { ExecutiveReportModal } from './components/ExecutiveReportModal';
import { SensoryGardenDashboard } from './components/SensoryGardenDashboard';
import { LimuruEbikesDashboard } from './components/LimuruEbikesDashboard';
import { CombinedExperiencesAnalytics } from './components/CombinedExperiencesAnalytics';

import {
  WaterWeeklyReading,
  WaterDailyReading,
  ElectricityPostpaidReading,
  ElectricityPrepaidToken,
  MeterCategory,
  MeterDefinition,
  GoogleSheetsConfig,
  AppUser,
  SharedWorkspaceLinkState,
  BusinessDivision,
  GuideProfile,
  SensoryGardenBooking,
  SensoryProduct,
  SensoryPosSale,
  EbikeBooking,
} from './types';
import {
  initializeStorage,
  getWaterWeeklyReadings,
  getWaterDailyReadings,
  getElectricityPostpaidReadings,
  getElectricityPrepaidTokens,
  saveWaterWeeklyReading,
  deleteWaterWeeklyReading,
  saveElectricityPostpaidReading,
  deleteElectricityPostpaidReading,
  saveElectricityPrepaidToken,
  deleteElectricityPrepaidToken,
  saveWaterDailyReading,
  deleteWaterDailyReading,
  resetToDefaultSeedData,
  clearAllStoresToZero,
} from './utils/storage';
import { exportComprehensiveUtilityWorkbook } from './utils/excelExport';
import {
  initAuth,
  getCurrentUser,
  getCachedAccessToken,
  triggerSingleStepGoogleLink,
  triggerDirectGisSignIn,
} from './utils/googleAuth';
import {
  getSheetsConfig,
  saveSheetsConfig,
  upsertRecordToSheet,
  pushRecordViaAppsScriptBridge,
  isValidAppsScriptBridgeUrl,
  enqueuePendingSync,
  flushPendingSyncQueue,
  getTargetTabForRecord,
  applySharedWorkspaceConfigToLocal,
} from './utils/googleSheetsSync';
import {
  isCurrentAuthOwner,
  saveSharedWorkspaceConfigToCloud,
  subscribeMeterRegistryDocs,
  subscribeSharedWorkspaceConfig,
} from './utils/firebaseDb';
import {
  applyCloudMeterRegistryDocs,
  getActiveMetersCatalog,
  getRemovedBuiltInMeters,
  onboardNewMeter,
  removeMeterFromRegistry,
  restoreBuiltInMeter,
  subscribeMeterRegistryChange,
} from './utils/meterRegistry';
import {
  CalendarMappingSettings,
  createPosSaleRecord,
  deleteProduct,
  EXPERIENCE_STORAGE_KEYS,
  fetchAllEbikeBookings,
  fetchAllGuides,
  fetchAllPosSales,
  fetchAllProducts,
  fetchAllSensoryBookings,
  getLocalCalendarMapping,
  getLocalEbikeBookings,
  getLocalGuides,
  getLocalPosSales,
  getLocalProducts,
  getLocalSensoryBookings,
  removeEbikeBooking,
  removeSensoryBooking,
  saveGuideProfile,
  saveLocalCalendarMapping,
  sortEbikeBookingsList,
  sortSensoryBookingsList,
  subscribeEbikeBookings,
  subscribeGuides,
  subscribePosSales,
  subscribeProducts,
  subscribeSensoryBookings,
  upsertEbikeBooking,
  upsertProduct,
  upsertSensoryBooking,
} from './utils/experiencesStorage';
import {
  computeGuidePerformance,
  exportWeeklyReportPdf,
  getAvailableSunFriWeeks,
  getSundayToFridayWeekInfo,
} from './utils/experiencesLogic';
import { RotateCcw, Check, Download, Trash2, FileText } from 'lucide-react';

const VALID_UTILITY_TABS: NavTab[] = [
  'dashboard',
  'analytics',
  'water_weekly',
  'water_daily_special',
  'water_billing',
  'electricity_postpaid',
  'electricity_prepaid',
  'meter_registry',
  'google_sheets',
];

const VALID_DIVISIONS: BusinessDivision[] = [
  'utility',
  'sensory_garden',
  'limuru_ebikes',
  'combined_analytics',
];

export default function App() {
  const [activeDivision, setActiveDivision] = useState<BusinessDivision>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const div = params.get('division');
      if (div && VALID_DIVISIONS.includes(div as BusinessDivision)) {
        return div as BusinessDivision;
      }
      const tab = params.get('tab');
      if (tab && VALID_UTILITY_TABS.includes(tab as NavTab)) {
        return 'utility';
      }
    }
    return 'sensory_garden';
  });

  const [activeUtilityTab, setActiveUtilityTab] = useState<NavTab>(() => {
    if (typeof window !== 'undefined') {
      const param = new URLSearchParams(window.location.search).get('tab');
      if (param && VALID_UTILITY_TABS.includes(param as NavTab)) {
        return param as NavTab;
      }
    }
    return 'dashboard';
  });
  const [activeSensoryTab, setActiveSensoryTab] =
    useState<SensorySubTab>('bookings');
  const [activeEbikeTab, setActiveEbikeTab] = useState<EbikeSubTab>('bookings');

  const [currentUser, setCurrentUser] = useState<AppUser | null>(getCurrentUser);
  const [accessToken, setAccessToken] = useState<string | null>(
    getCachedAccessToken
  );
  const [isSigningInGoogle, setIsSigningInGoogle] = useState(false);
  const [sheetsConfig, setSheetsConfig] =
    useState<GoogleSheetsConfig>(getSheetsConfig);
  const [sharedWorkspace, setSharedWorkspace] =
    useState<SharedWorkspaceLinkState | null>(null);
  const [calendarMapping, setCalendarMapping] =
    useState<CalendarMappingSettings>(getLocalCalendarMapping);
  const [activeMeters, setActiveMeters] = useState<MeterDefinition[]>(
    getActiveMetersCatalog
  );
  const [removedBuiltInMeters, setRemovedBuiltInMeters] = useState<
    MeterDefinition[]
  >(getRemovedBuiltInMeters);

  const [isDark, setIsDark] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      return (
        localStorage.getItem('gpf_theme') === 'dark' ||
        (!localStorage.getItem('gpf_theme') &&
          window.matchMedia('(prefers-color-scheme: dark)').matches)
      );
    }
    return false;
  });

  // Utility Data states
  const [weeklyWater, setWeeklyWater] = useState<WaterWeeklyReading[]>([]);
  const [dailyWater, setDailyWater] = useState<WaterDailyReading[]>([]);
  const [postpaidPower, setPostpaidPower] = useState<
    ElectricityPostpaidReading[]
  >([]);
  const [prepaidTokens, setPrepaidTokens] = useState<ElectricityPrepaidToken[]>(
    []
  );
  const [isLoading, setIsLoading] = useState<boolean>(true);

  // Sensory Garden & Limuru E-Bikes Data states
  const [guides, setGuides] = useState<GuideProfile[]>(getLocalGuides);
  const [sensoryBookings, setSensoryBookings] = useState<SensoryGardenBooking[]>(
    getLocalSensoryBookings
  );
  const [sensoryProducts, setSensoryProducts] =
    useState<SensoryProduct[]>(getLocalProducts);
  const [posSales, setPosSales] = useState<SensoryPosSale[]>(getLocalPosSales);
  const [ebikeBookings, setEbikeBookings] = useState<EbikeBooking[]>(
    getLocalEbikeBookings
  );

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [modalCategory, setModalCategory] =
    useState<MeterCategory>('water_weekly');
  const [modalMeterId, setModalMeterId] = useState<string | undefined>(
    undefined
  );
  const [isReportModalOpen, setIsReportModalOpen] = useState<boolean>(false);

  // Toast feedback & auth error
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [ownerAuthError, setOwnerAuthError] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3800);
  }, []);

  // Dark mode effect
  useEffect(() => {
    if (isDark) {
      document.documentElement.classList.add('dark');
      localStorage.setItem('gpf_theme', 'dark');
    } else {
      document.documentElement.classList.remove('dark');
      localStorage.setItem('gpf_theme', 'light');
    }
  }, [isDark]);

  // Load Utility data on startup
  const reloadUtilityData = async (forceReset = false) => {
    setIsLoading(true);
    await initializeStorage(forceReset);
    const [wWeekly, wDaily, ePostpaid, ePrepaid] = await Promise.all([
      getWaterWeeklyReadings(),
      getWaterDailyReadings(),
      getElectricityPostpaidReadings(),
      getElectricityPrepaidTokens(),
    ]);

    setWeeklyWater(wWeekly.sort((a, b) => b.date.localeCompare(a.date)));
    setDailyWater(wDaily.sort((a, b) => a.date.localeCompare(b.date)));
    setPostpaidPower(ePostpaid.sort((a, b) => b.date.localeCompare(a.date)));
    setPrepaidTokens(ePrepaid.sort((a, b) => b.date.localeCompare(a.date)));
    setIsLoading(false);
  };

  // Load Sensory Garden & Limuru E-Bikes data
  const reloadExperiencesData = useCallback(async () => {
    const [gList, sgList, prodList, salesList, ebList] = await Promise.all([
      fetchAllGuides(),
      fetchAllSensoryBookings(),
      fetchAllProducts(),
      fetchAllPosSales(),
      fetchAllEbikeBookings(),
    ]);
    setGuides(gList);
    setSensoryBookings(sgList);
    setSensoryProducts(prodList);
    setPosSales(salesList);
    setEbikeBookings(ebList);
  }, []);

  useEffect(() => {
    reloadUtilityData();
    reloadExperiencesData();
  }, [reloadExperiencesData]);

  // Re-sync Firestore records and attach real-time listeners (live across devices & tabs)
  useEffect(() => {
    const unsubGuides = subscribeGuides(setGuides);
    const unsubProducts = subscribeProducts(setSensoryProducts);
    const unsubSensory = subscribeSensoryBookings(setSensoryBookings);
    const unsubPos = subscribePosSales(setPosSales);
    const unsubEbikes = subscribeEbikeBookings(setEbikeBookings);

    if (currentUser) {
      reloadExperiencesData();
    }

    return () => {
      unsubGuides();
      unsubProducts();
      unsubSensory();
      unsubPos();
      unsubEbikes();
    };
  }, [currentUser, reloadExperiencesData]);

  // Real-time cross-tab sync via localStorage storage events
  useEffect(() => {
    const handleStorage = (e: StorageEvent) => {
      if (!e.key) return;
      if (e.key === EXPERIENCE_STORAGE_KEYS.EBIKE_BOOKINGS) {
        setEbikeBookings(sortEbikeBookingsList(getLocalEbikeBookings()));
      } else if (e.key === EXPERIENCE_STORAGE_KEYS.SG_BOOKINGS) {
        setSensoryBookings(sortSensoryBookingsList(getLocalSensoryBookings()));
      } else if (e.key === EXPERIENCE_STORAGE_KEYS.SG_POS_SALES) {
        setPosSales(getLocalPosSales());
      } else if (e.key === EXPERIENCE_STORAGE_KEYS.SG_PRODUCTS) {
        setSensoryProducts(getLocalProducts());
      } else if (e.key === EXPERIENCE_STORAGE_KEYS.GUIDES) {
        setGuides(getLocalGuides());
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  // Subscribe to dynamic meter registry changes (local + Firestore)
  useEffect(() => {
    const unsubLocal = subscribeMeterRegistryChange((updated) => {
      setActiveMeters(updated);
      setRemovedBuiltInMeters(getRemovedBuiltInMeters());
    });

    const unsubCloudMeters = subscribeMeterRegistryDocs(
      (docs) => {
        const updated = applyCloudMeterRegistryDocs(docs);
        setActiveMeters(updated);
        setRemovedBuiltInMeters(getRemovedBuiltInMeters());
      },
      (err) => {
        console.warn('Firestore meter subscription warning:', err.message);
      }
    );

    return () => {
      unsubLocal();
      unsubCloudMeters();
    };
  }, []);

  // Subscribe to Firestore shared Google account & workspace config
  useEffect(() => {
    const unsubWorkspace = subscribeSharedWorkspaceConfig(
      (shared) => {
        setSharedWorkspace(shared);
        if (shared) {
          const merged = applySharedWorkspaceConfigToLocal(shared);
          setSheetsConfig(merged);
          if (shared.sensoryCalendarId || shared.ebikeCalendarId) {
            const nextCal: CalendarMappingSettings = {
              sensoryCalendarId: shared.sensoryCalendarId || 'primary',
              sensoryCalendarName:
                shared.sensoryCalendarName || 'Primary Calendar',
              ebikeCalendarId: shared.ebikeCalendarId || 'primary',
              ebikeCalendarName:
                shared.ebikeCalendarName || 'Primary Calendar',
            };
            saveLocalCalendarMapping(nextCal);
            setCalendarMapping(nextCal);
          }
        }
      },
      (err) => {
        console.warn('Firestore workspace config warning:', err.message);
      }
    );

    return () => {
      unsubWorkspace();
    };
  }, []);

  // Modal openers
  const handleOpenQuickEntry = (
    category: MeterCategory = 'water_weekly',
    meterId?: string
  ) => {
    setModalCategory(category);
    setModalMeterId(meterId);
    setIsModalOpen(true);
  };

  // Auth state listener
  useEffect(() => {
    const unsubscribe = initAuth(
      (user, token) => {
        setCurrentUser(user);
        setAccessToken(token);
      },
      () => {
        setCurrentUser(null);
        setAccessToken(null);
      }
    );
    return () => {
      if (typeof unsubscribe === 'function') unsubscribe();
    };
  }, []);

  // Auto-flush queued sync items whenever an access token or Sheet Bridge URL is ready
  useEffect(() => {
    if (
      accessToken ||
      (sheetsConfig.autoSyncEnabled &&
        isValidAppsScriptBridgeUrl(sheetsConfig.appsScriptBridgeUrl || ''))
    ) {
      flushPendingSyncQueue(sheetsConfig, accessToken).then((res) => {
        if (res.synced > 0) {
          showToast(`Synced ${res.synced} queued reading(s) to Google Sheets`);
        }
      });
    }
  }, [accessToken, sheetsConfig, showToast]);

  const isOwner = isCurrentAuthOwner(currentUser);

  const persistOwnerLinkToCloud = async (
    user: AppUser,
    configOverride?: GoogleSheetsConfig
  ) => {
    if (!isCurrentAuthOwner(user)) return;
    try {
      const cfg = configOverride || getSheetsConfig();
      const calCfg = getLocalCalendarMapping();
      await saveSharedWorkspaceConfigToCloud({
        isGoogleLinked: true,
        linkedAccountName: user.displayName || 'Farm Coordinator',
        linkedAccountPhotoUrl: user.photoURL || undefined,
        linkedAt: sharedWorkspace?.linkedAt || Date.now(),
        linkedEmail: user.email,
        sheetsConfig: {
          ...cfg,
          sensoryCalendarId: calCfg.sensoryCalendarId,
          sensoryCalendarName: calCfg.sensoryCalendarName,
          ebikeCalendarId: calCfg.ebikeCalendarId,
          ebikeCalendarName: calCfg.ebikeCalendarName,
        },
      });
    } catch (err) {
      console.warn('Failed to persist shared Google link to Firestore:', err);
    }
  };

  const handleOwnerSignIn = () => {
    setOwnerAuthError(null);
    setIsSigningInGoogle(true);
    triggerSingleStepGoogleLink(
      async (user, token) => {
        setIsSigningInGoogle(false);
        setOwnerAuthError(null);
        setCurrentUser(user);
        setAccessToken(token);
        const cfg = getSheetsConfig();
        setSheetsConfig(cfg);
        await persistOwnerLinkToCloud(user, cfg);
        showToast(
          isCurrentAuthOwner(user)
            ? 'Google Account linked (Calendar & Sheets active across sessions)'
            : `Signed in as ${user.displayName || user.email || 'Google User'}`
        );
      },
      (err) => {
        setIsSigningInGoogle(false);
        const msg = err.message || 'Google sign-in could not be completed';
        setOwnerAuthError(msg);
        showToast(msg);
      }
    );
  };

  const handleOwnerDirectGisSignIn = () => {
    setOwnerAuthError(null);
    setIsSigningInGoogle(true);
    triggerDirectGisSignIn(
      async (user, token) => {
        setIsSigningInGoogle(false);
        setOwnerAuthError(null);
        setCurrentUser(user);
        setAccessToken(token);
        const cfg = getSheetsConfig();
        setSheetsConfig(cfg);
        await persistOwnerLinkToCloud(user, cfg);
        showToast(
          `Google Calendar & Sheets connected for ${user.displayName || user.email || 'Google User'}`
        );
      },
      (err) => {
        setIsSigningInGoogle(false);
        const msg = err.message || 'Direct Google OAuth could not be completed';
        setOwnerAuthError(msg);
        showToast(msg);
      }
    );
  };

  const handleSaveCalendarMapping = async (next: CalendarMappingSettings) => {
    saveLocalCalendarMapping(next);
    setCalendarMapping(next);
    const updatedSheets: GoogleSheetsConfig = {
      ...getSheetsConfig(),
      sensoryCalendarId: next.sensoryCalendarId,
      sensoryCalendarName: next.sensoryCalendarName,
      ebikeCalendarId: next.ebikeCalendarId,
      ebikeCalendarName: next.ebikeCalendarName,
    };
    saveSheetsConfig(updatedSheets);
    setSheetsConfig(updatedSheets);
    if (currentUser && isCurrentAuthOwner(currentUser)) {
      await persistOwnerLinkToCloud(currentUser, updatedSheets);
    }
    showToast('Updated Google Calendar mapping.');
  };

  // --- Sensory Garden & Limuru E-Bikes Mutation Handlers ---

  const handleAddGuide = async (
    name: string,
    division: 'sensory_garden' | 'limuru_ebikes'
  ) => {
    const clean = name.trim();
    if (!clean) return;
    const existing = guides.find(
      (g) => g.name.trim().toLowerCase() === clean.toLowerCase()
    );
    const idPrefix = division === 'limuru_ebikes' ? 'guide_ebike_' : 'guide_';
    const id =
      existing?.id ||
      `${idPrefix}${clean.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`;
    const nextDivisions: Array<'sensory_garden' | 'limuru_ebikes'> = existing
      ? Array.from(new Set([...existing.divisions, division]))
      : [division];
    const updated = await saveGuideProfile({
      id,
      name: clean,
      divisions: nextDivisions,
      isActive: true,
      isDefault: existing?.isDefault ?? false,
    });
    setGuides(updated);
    const label =
      division === 'limuru_ebikes' ? 'Limuru E-Bikes' : 'Sensory Garden';
    showToast(`Added "${clean}" to ${label} guide roster`);
  };

  const handleSaveSensoryBooking = async (booking: SensoryGardenBooking) => {
    setSensoryBookings((prev) =>
      sortSensoryBookingsList([
        booking,
        ...prev.filter((item) => item.id !== booking.id),
      ])
    );
    try {
      const updated = await upsertSensoryBooking(booking);
      setSensoryBookings(sortSensoryBookingsList(updated));
      showToast(`Saved Sensory Garden booking for ${booking.clientName}`);
    } catch (err) {
      console.warn('Sensory Garden booking cloud sync warning:', err);
      showToast(
        `Saved ${booking.clientName} on this device (cloud sync will retry when online).`
      );
    }
  };

  const handleDeleteSensoryBooking = async (id: string) => {
    setSensoryBookings((prev) => prev.filter((item) => item.id !== id));
    try {
      const updated = await removeSensoryBooking(id);
      setSensoryBookings(sortSensoryBookingsList(updated));
      showToast('Sensory Garden booking removed');
    } catch (err) {
      console.warn('Sensory Garden booking cloud delete warning:', err);
      showToast('Removed locally (cloud sync pending).');
    }
  };

  const handleCompletePosSale = async (
    sale: SensoryPosSale,
    updatedProducts: SensoryProduct[]
  ) => {
    const updatedMap = new Map(updatedProducts.map((p) => [p.id, p]));
    setSensoryProducts((prev) =>
      prev.map((item) => updatedMap.get(item.id) || item)
    );
    setPosSales((prev) => [sale, ...prev.filter((s) => s.id !== sale.id)]);
    showToast(`Sale recorded (${sale.items.length} item(s)) & stock deducted.`);

    try {
      let latestProducts = sensoryProducts;
      for (const prod of updatedProducts) {
        latestProducts = await upsertProduct(prod);
      }
      setSensoryProducts(latestProducts);
      const updatedSales = await createPosSaleRecord(sale);
      setPosSales(updatedSales);
    } catch (err) {
      console.warn('POS sale cloud sync warning:', err);
      showToast('Sale recorded locally (cloud sync pending).');
    }
  };

  const handleUpdateProduct = async (product: SensoryProduct) => {
    const updated = await upsertProduct(product);
    setSensoryProducts(updated);
    showToast(`Inventory updated for ${product.name}`);
  };

  const handleDeleteProduct = async (product: SensoryProduct) => {
    setSensoryProducts((prev) =>
      prev.map((item) =>
        item.id === product.id ? { ...item, isActive: false } : item
      )
    );
    try {
      const updated = await deleteProduct(product);
      setSensoryProducts(updated);
      showToast(`Deleted "${product.name}" from product catalog`);
    } catch (err) {
      console.warn('Product delete cloud sync warning:', err);
      showToast(`Deleted "${product.name}" locally (cloud sync pending).`);
    }
  };

  const handleSaveEbikeBooking = async (
    booking: EbikeBooking,
    crossLinkedSensory?: SensoryGardenBooking
  ) => {
    // Immediately reflect the new/updated booking in live UI state
    setEbikeBookings((prev) =>
      sortEbikeBookingsList([
        booking,
        ...prev.filter((item) => item.id !== booking.id),
      ])
    );
    if (crossLinkedSensory) {
      setSensoryBookings((prev) =>
        sortSensoryBookingsList([
          crossLinkedSensory,
          ...prev.filter((item) => item.id !== crossLinkedSensory.id),
        ])
      );
    }

    try {
      const updatedEbikes = await upsertEbikeBooking(booking);
      setEbikeBookings(sortEbikeBookingsList(updatedEbikes));
      if (crossLinkedSensory) {
        const updatedSensory = await upsertSensoryBooking(crossLinkedSensory);
        setSensoryBookings(sortSensoryBookingsList(updatedSensory));
        showToast(
          `Saved E-Bike booking & cross-linked Sensory Garden tour for ${booking.clientName}`
        );
      } else {
        showToast(`Saved E-Bike booking for ${booking.clientName}`);
      }
    } catch (err) {
      console.warn('E-Bike booking cloud sync warning:', err);
      showToast(
        `Saved ${booking.clientName} on this device (cloud sync will retry when online).`
      );
    }
  };

  const handleDeleteEbikeBooking = async (booking: EbikeBooking) => {
    setEbikeBookings((prev) => prev.filter((item) => item.id !== booking.id));
    if (booking.linkedSensoryBookingId) {
      setSensoryBookings((prev) =>
        prev.filter((item) => item.id !== booking.linkedSensoryBookingId)
      );
    }
    try {
      const updatedEbikes = await removeEbikeBooking(booking.id);
      setEbikeBookings(sortEbikeBookingsList(updatedEbikes));
      if (booking.linkedSensoryBookingId) {
        const updatedSensory = await removeSensoryBooking(
          booking.linkedSensoryBookingId
        );
        setSensoryBookings(sortSensoryBookingsList(updatedSensory));
      }
      showToast('E-Bike booking removed');
    } catch (err) {
      console.warn('E-Bike booking cloud delete warning:', err);
      showToast('Removed locally (cloud sync pending).');
    }
  };

  // --- Dynamic Meter Management (Utility Division) ---

  const handleOnboardMeter = async (input: {
    name: string;
    category: MeterCategory;
    location: string;
    meterNumber?: string;
    notes?: string;
    targetBaselineConsumption?: number;
  }) => {
    const { meter, syncedToCloud } = await onboardNewMeter(input);
    setActiveMeters(getActiveMetersCatalog());
    setRemovedBuiltInMeters(getRemovedBuiltInMeters());

    const currentCfg = getSheetsConfig();
    const updatedCfg: GoogleSheetsConfig = {
      ...currentCfg,
      meterWorksheets: {
        ...(currentCfg.meterWorksheets || {}),
        [meter.id]: meter.name,
      },
    };
    saveSheetsConfig(updatedCfg);
    setSheetsConfig(updatedCfg);

    if (isCurrentAuthOwner(currentUser)) {
      await persistOwnerLinkToCloud(currentUser!, updatedCfg);
    }

    showToast(
      syncedToCloud
        ? `Onboarded "${meter.name}" across all farm devices`
        : `Onboarded "${meter.name}" locally`
    );
  };

  const handleRemoveMeter = async (meter: MeterDefinition) => {
    const { syncedToCloud } = await removeMeterFromRegistry(meter);
    setActiveMeters(getActiveMetersCatalog());
    setRemovedBuiltInMeters(getRemovedBuiltInMeters());
    showToast(
      syncedToCloud
        ? `Removed "${meter.name}" across all farm devices`
        : `Removed "${meter.name}" locally`
    );
  };

  const handleRestoreMeter = async (meter: MeterDefinition) => {
    const { syncedToCloud } = await restoreBuiltInMeter(meter);
    setActiveMeters(getActiveMetersCatalog());
    setRemovedBuiltInMeters(getRemovedBuiltInMeters());
    showToast(
      syncedToCloud
        ? `Restored "${meter.name}" across all farm devices`
        : `Restored "${meter.name}" locally`
    );
  };

  // Background Google Sheets Synchronization helper
  const syncRecordInBackground = async (category: MeterCategory, item: any) => {
    const cfg = getSheetsConfig();
    setSheetsConfig(cfg);
    if (!cfg.autoSyncEnabled) {
      return;
    }

    if (accessToken && cfg.spreadsheetId) {
      try {
        const res = await upsertRecordToSheet(category, item, cfg, accessToken);
        const actionLabel =
          res.action === 'insert' ? 'Appended to' : 'Updated row in';
        const targetTab =
          res.targetSheet || getTargetTabForRecord(category, item, cfg);
        showToast(`Saved & ${actionLabel} Google Sheet '${targetTab}'`);
        return;
      } catch (err: any) {
        console.error('Google Sheets background sync failed:', err);
        enqueuePendingSync(category, 'upsert', item);
        showToast(
          `Saved locally. Queued for Sheets sync: ${err.message || 'Connection error'}`
        );
        return;
      }
    }

    if (isValidAppsScriptBridgeUrl(cfg.appsScriptBridgeUrl || '')) {
      try {
        const res = await pushRecordViaAppsScriptBridge(category, item, cfg);
        showToast(
          `Saved & synced via Shared Sheet Bridge to '${res.targetSheet}'`
        );
        return;
      } catch (err: any) {
        console.error('Shared Sheet Bridge sync failed:', err);
        enqueuePendingSync(category, 'upsert', item);
        showToast(
          `Saved locally. Queued for Sheet sync (${err.message || 'Bridge error'})`
        );
        return;
      }
    }

    if (cfg.spreadsheetId) {
      enqueuePendingSync(category, 'upsert', item);
      showToast('Saved locally & queued for linked Google Sheet sync.');
    }
  };

  // Utility Add / Save handlers
  const handleSaveWeekly = async (item: WaterWeeklyReading) => {
    await saveWaterWeeklyReading(item);
    await reloadUtilityData();
    showToast(`Weekly water reading recorded for ${item.date}`);
    syncRecordInBackground('water_weekly', item);
  };

  const handleDeleteWeekly = async (id: string) => {
    if (confirm('Delete this weekly water entry?')) {
      await deleteWaterWeeklyReading(id);
      await reloadUtilityData();
      showToast('Weekly reading deleted');
    }
  };

  const handleSaveDaily = async (item: WaterDailyReading) => {
    await saveWaterDailyReading(item);
    await reloadUtilityData();
    showToast(`Daily water reading saved (${item.totalConsumption} m³)`);
    syncRecordInBackground('water_daily_special', item);
  };

  const handleDeleteDaily = async (id: string) => {
    if (confirm('Delete this daily water entry?')) {
      await deleteWaterDailyReading(id);
      await reloadUtilityData();
      showToast('Daily reading deleted');
    }
  };

  const handleSavePostpaid = async (item: ElectricityPostpaidReading) => {
    await saveElectricityPostpaidReading(item);
    await reloadUtilityData();
    showToast(`Postpaid electricity bill recorded for ${item.date}`);
    syncRecordInBackground('electricity_postpaid', item);
  };

  const handleDeletePostpaid = async (id: string) => {
    if (confirm('Delete this postpaid electricity entry?')) {
      await deleteElectricityPostpaidReading(id);
      await reloadUtilityData();
      showToast('Postpaid reading deleted');
    }
  };

  const handleSavePrepaid = async (item: ElectricityPrepaidToken) => {
    await saveElectricityPrepaidToken(item);
    await reloadUtilityData();
    showToast(`Token purchase saved: ${item.tokenUnitsKwh} kWh`);
    syncRecordInBackground('electricity_prepaid', item);
  };

  const handleDeletePrepaid = async (id: string) => {
    if (confirm('Delete this token purchase record?')) {
      await deleteElectricityPrepaidToken(id);
      await reloadUtilityData();
      showToast('Token record deleted');
    }
  };

  // Excel export (Utility)
  const handleExportExcel = () => {
    exportComprehensiveUtilityWorkbook(
      weeklyWater,
      dailyWater,
      postpaidPower,
      prepaidTokens
    );
    showToast('Excel report generated and downloaded (.xlsx)');
  };

  // Primary Navbar CTA handler (contextual to active division)
  const handleNavbarPrimaryAction = () => {
    if (activeDivision === 'utility') {
      handleOpenQuickEntry('water_weekly');
    } else if (activeDivision === 'sensory_garden') {
      setActiveSensoryTab('bookings');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (activeDivision === 'limuru_ebikes') {
      setActiveEbikeTab('bookings');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      const todayWeek = getSundayToFridayWeekInfo(
        new Date().toISOString().split('T')[0]
      );
      const weeks = getAvailableSunFriWeeks(
        sensoryBookings,
        posSales,
        ebikeBookings
      );
      const weekInfo =
        weeks.find((w) => w.weekKey === todayWeek.weekKey) || weeks[0];
      const guideRows = computeGuidePerformance(
        guides.filter((g) => g.isActive).map((g) => g.name),
        sensoryBookings,
        posSales,
        ebikeBookings,
        { weekKey: weekInfo.weekKey, strictSunToFriOnly: true }
      );
      void exportWeeklyReportPdf({
        weekInfo,
        strictSunToFriOnly: true,
        includeSensoryLogo: true,
        guideRows,
        sgBookings: sensoryBookings.filter(
          (b) => getSundayToFridayWeekInfo(b.visitDate).weekKey === weekInfo.weekKey
        ),
        posSales: posSales.filter(
          (s) => getSundayToFridayWeekInfo(s.saleDate).weekKey === weekInfo.weekKey
        ),
        ebikeBookings: ebikeBookings.filter(
          (b) => getSundayToFridayWeekInfo(b.rideDate).weekKey === weekInfo.weekKey
        ),
        products: sensoryProducts.filter((p) => p.isActive),
      }).then(() => {
        showToast('Sunday–Friday Weekly PDF report downloaded.');
      });
    }
  };

  const handleResetData = async () => {
    if (
      confirm(
        'Reset utility system to official baseline with Browns Water Meter (41 weeks) and TTA Water Meter (34 days) records?'
      )
    ) {
      await resetToDefaultSeedData();
      await reloadUtilityData(true);
      showToast('Browns Water Meter and TTA records loaded successfully');
    }
  };

  const handleClearAllToZero = async () => {
    if (
      confirm(
        'Are you sure you want to CLEAR ALL utility readings from ALL meters to 0?'
      )
    ) {
      await clearAllStoresToZero();
      await reloadUtilityData();
      showToast('All utility meters cleared to zero');
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col font-sans transition-colors w-full max-w-full overflow-x-hidden">
      {/* Unified Multi-Division Navbar */}
      <Navbar
        activeDivision={activeDivision}
        onDivisionChange={setActiveDivision}
        activeUtilityTab={activeUtilityTab}
        onUtilityTabChange={setActiveUtilityTab}
        activeSensoryTab={activeSensoryTab}
        onSensoryTabChange={setActiveSensoryTab}
        activeEbikeTab={activeEbikeTab}
        onEbikeTabChange={setActiveEbikeTab}
        onPrimaryAction={handleNavbarPrimaryAction}
        onExportExcel={handleExportExcel}
        isDark={isDark}
        onToggleDark={() => setIsDark(!isDark)}
        currentUser={currentUser}
        hasGoogleToken={Boolean(accessToken)}
        onNavbarGoogleSignIn={handleOwnerSignIn}
        isSigningInGoogle={isSigningInGoogle}
        meterCount={activeMeters.length}
      />

      {/* Main Container */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6 min-w-0">
        {isLoading && activeDivision === 'utility' ? (
          <div className="py-24 text-center">
            <div className="inline-block w-8 h-8 border-4 border-emerald-500 border-t-transparent rounded-full animate-spin mb-3"></div>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Initializing Gathoni Park Farm records...
            </p>
          </div>
        ) : (
          <>
            {activeDivision === 'sensory_garden' && (
              <SensoryGardenDashboard
                activeSubTab={activeSensoryTab}
                onSubTabChange={setActiveSensoryTab}
                bookings={sensoryBookings}
                ebikeBookings={ebikeBookings}
                products={sensoryProducts}
                posSales={posSales}
                guides={guides}
                currentUser={currentUser}
                accessToken={accessToken}
                onGoogleSignIn={handleOwnerSignIn}
                onDirectGisSignIn={handleOwnerDirectGisSignIn}
                isSigningIn={isSigningInGoogle}
                authError={ownerAuthError}
                calendarMapping={calendarMapping}
                onSaveCalendarMapping={handleSaveCalendarMapping}
                onSaveBooking={handleSaveSensoryBooking}
                onDeleteBooking={handleDeleteSensoryBooking}
                onCompletePosSale={handleCompletePosSale}
                onUpdateProduct={handleUpdateProduct}
                onDeleteProduct={handleDeleteProduct}
                onAddGuide={(name) => handleAddGuide(name, 'sensory_garden')}
                onNotify={showToast}
              />
            )}

            {activeDivision === 'limuru_ebikes' && (
              <LimuruEbikesDashboard
                activeSubTab={activeEbikeTab}
                onSubTabChange={setActiveEbikeTab}
                ebikeBookings={ebikeBookings}
                sensoryBookings={sensoryBookings}
                posSales={posSales}
                guides={guides}
                currentUser={currentUser}
                accessToken={accessToken}
                onGoogleSignIn={handleOwnerSignIn}
                onDirectGisSignIn={handleOwnerDirectGisSignIn}
                isSigningIn={isSigningInGoogle}
                authError={ownerAuthError}
                calendarMapping={calendarMapping}
                onSaveCalendarMapping={handleSaveCalendarMapping}
                onSaveEbikeBooking={handleSaveEbikeBooking}
                onDeleteEbikeBooking={handleDeleteEbikeBooking}
                onAddGuide={(name) => handleAddGuide(name, 'limuru_ebikes')}
                onNotify={showToast}
              />
            )}

            {activeDivision === 'combined_analytics' && (
              <CombinedExperiencesAnalytics
                sensoryBookings={sensoryBookings}
                posSales={posSales}
                ebikeBookings={ebikeBookings}
                products={sensoryProducts.filter((p) => p.isActive)}
                guides={guides}
                onNotify={showToast}
              />
            )}

            {activeDivision === 'utility' && (
              <>
                {activeUtilityTab === 'dashboard' && (
                  <AnalyticsDashboard
                    meters={activeMeters}
                    weeklyWater={weeklyWater}
                    dailyWater={dailyWater}
                    postpaidPower={postpaidPower}
                    prepaidTokens={prepaidTokens}
                    onOpenQuickEntry={handleOpenQuickEntry}
                    onNavigateTab={setActiveUtilityTab}
                    onExportExcel={handleExportExcel}
                    onOpenReport={() => setIsReportModalOpen(true)}
                  />
                )}

                {activeUtilityTab === 'analytics' && (
                  <UtilityAnalytics
                    meters={activeMeters}
                    weeklyWater={weeklyWater}
                    dailyWater={dailyWater}
                    postpaidPower={postpaidPower}
                    prepaidTokens={prepaidTokens}
                    onExportExcel={handleExportExcel}
                    onOpenReport={() => setIsReportModalOpen(true)}
                  />
                )}

                {activeUtilityTab === 'water_weekly' && (
                  <WaterWeeklySection
                    meters={activeMeters}
                    data={weeklyWater}
                    onAddRow={() => handleOpenQuickEntry('water_weekly')}
                    onDeleteRow={handleDeleteWeekly}
                  />
                )}

                {activeUtilityTab === 'water_daily_special' && (
                  <WaterDailySection
                    meters={activeMeters}
                    data={dailyWater}
                    onAddRow={() => handleOpenQuickEntry('water_daily_special')}
                    onDeleteRow={handleDeleteDaily}
                  />
                )}

                {activeUtilityTab === 'water_billing' && (
                  <WaterBillingSection
                    meters={activeMeters}
                    weeklyWater={weeklyWater}
                    dailyWater={dailyWater}
                    onNotify={showToast}
                  />
                )}

                {activeUtilityTab === 'electricity_postpaid' && (
                  <ElectricityPostpaidSection
                    meters={activeMeters}
                    data={postpaidPower}
                    onAddRow={() => handleOpenQuickEntry('electricity_postpaid')}
                    onDeleteRow={handleDeletePostpaid}
                  />
                )}

                {activeUtilityTab === 'electricity_prepaid' && (
                  <ElectricityPrepaidSection
                    meters={activeMeters}
                    data={prepaidTokens}
                    onAddRow={() => handleOpenQuickEntry('electricity_prepaid')}
                    onDeleteRow={handleDeletePrepaid}
                  />
                )}

                {activeUtilityTab === 'meter_registry' && (
                  <MeterRegistryManager
                    meters={activeMeters}
                    removedBuiltInMeters={removedBuiltInMeters}
                    isOwner={isOwner}
                    currentUser={currentUser}
                    onSignInAsOwner={handleOwnerSignIn}
                    onDirectGisSignInAsOwner={handleOwnerDirectGisSignIn}
                    ownerAuthError={ownerAuthError}
                    onDismissOwnerAuthError={() => setOwnerAuthError(null)}
                    onOnboardMeter={handleOnboardMeter}
                    onRemoveMeter={handleRemoveMeter}
                    onRestoreMeter={handleRestoreMeter}
                    weeklyWater={weeklyWater}
                    dailyWater={dailyWater}
                    postpaidPower={postpaidPower}
                    prepaidTokens={prepaidTokens}
                    onOpenQuickEntry={handleOpenQuickEntry}
                  />
                )}

                {activeUtilityTab === 'google_sheets' && (
                  <GoogleSheetsSettings
                    currentUser={currentUser}
                    accessToken={accessToken}
                    sharedWorkspace={sharedWorkspace}
                    meters={activeMeters}
                    onAuthSuccess={async (user, token) => {
                      setCurrentUser(user);
                      setAccessToken(token);
                      const latestCfg = getSheetsConfig();
                      setSheetsConfig(latestCfg);
                      await persistOwnerLinkToCloud(user, latestCfg);
                    }}
                    onSignOut={() => {
                      setCurrentUser(null);
                      setAccessToken(null);
                      setSheetsConfig(getSheetsConfig());
                    }}
                    onWorkspaceConfigUpdated={() => {
                      setSheetsConfig(getSheetsConfig());
                    }}
                    weeklyWater={weeklyWater}
                    dailyWater={dailyWater}
                    postpaidPower={postpaidPower}
                    prepaidTokens={prepaidTokens}
                  />
                )}
              </>
            )}
          </>
        )}
      </main>

      {/* Global Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-5 right-5 z-50 bg-slate-900 text-white dark:bg-white dark:text-slate-900 px-4 py-2.5 rounded-lg shadow-xl text-xs font-semibold flex items-center gap-2 border border-slate-700 dark:border-slate-200">
          <Check className="w-4 h-4 text-emerald-400 dark:text-emerald-600" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Modal for Utility Reading Entry */}
      <ReadingEntryModal
        isOpen={isModalOpen}
        meters={activeMeters}
        initialCategory={modalCategory}
        initialMeterId={modalMeterId}
        allWeekly={weeklyWater}
        allDaily={dailyWater}
        allPostpaid={postpaidPower}
        allPrepaid={prepaidTokens}
        onSaveWeekly={handleSaveWeekly}
        onSaveDaily={handleSaveDaily}
        onSavePostpaid={handleSavePostpaid}
        onSavePrepaid={handleSavePrepaid}
        onClose={() => setIsModalOpen(false)}
      />

      {/* Executive Utility Report Preview & PDF Export Modal */}
      <ExecutiveReportModal
        isOpen={isReportModalOpen}
        onClose={() => setIsReportModalOpen(false)}
        meters={activeMeters}
        weeklyWater={weeklyWater}
        dailyWater={dailyWater}
        postpaidPower={postpaidPower}
        prepaidTokens={prepaidTokens}
        onNotify={showToast}
      />

      {/* Footer */}
      <footer className="border-t border-slate-200 dark:border-slate-800/80 bg-white dark:bg-slate-900 py-4 mt-12 text-xs text-slate-500 dark:text-slate-400">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div>
            <span className="font-semibold text-slate-700 dark:text-slate-300">
              Gathoni Park Operations Hub
            </span>{' '}
            · Sensory Garden Kenya · Limuru E-Bikes Tigoni · Utility Ledger
          </div>

          {activeDivision === 'utility' ? (
            <div className="flex items-center gap-3 text-[11px]">
              <button
                type="button"
                onClick={handleExportExcel}
                className="hover:text-emerald-600 transition-colors flex items-center gap-1 font-medium cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export .xlsx</span>
              </button>
              <span>·</span>
              <button
                type="button"
                onClick={() => setIsReportModalOpen(true)}
                className="hover:text-emerald-600 transition-colors flex items-center gap-1 font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5 text-emerald-600" />
                <span>Report</span>
              </button>
              <span>·</span>
              <button
                type="button"
                onClick={handleResetData}
                className="hover:text-emerald-600 transition-colors flex items-center gap-1 font-medium text-slate-500 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reload TTA Ledger</span>
              </button>
              <span>·</span>
              <button
                type="button"
                onClick={handleClearAllToZero}
                className="hover:text-red-600 transition-colors flex items-center gap-1 font-medium text-slate-400 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear All to Zero</span>
              </button>
            </div>
          ) : (
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              {activeDivision === 'sensory_garden'
                ? 'Currency: KSH · Weekly Reporting Cycle: Sunday – Saturday'
                : activeDivision === 'limuru_ebikes'
                  ? 'Currency: KSH · Weekly Reporting Cycle: Sunday – Friday'
                  : 'Currency: KSH · Sensory Garden: Sun–Sat · Limuru E-Bikes: Sun–Fri'}
            </div>
          )}
        </div>
      </footer>
    </div>
  );
}
