import React, { useState, useMemo } from 'react';
import {
  WaterWeeklyReading,
  WaterDailyReading,
  ElectricityPostpaidReading,
  ElectricityPrepaidToken,
  MeterCategory,
  MeterDefinition,
  AppUser,
} from '../types';
import { findLastReadingForMeter } from '../utils/storage';
import { formatNumber } from '../utils/calculations';
import { isBuiltInMeterId } from '../utils/meterRegistry';
import { OWNER_EMAIL } from '../utils/firebaseDb';
import {
  Droplet,
  Zap,
  MapPin,
  Plus,
  Search,
  Trash2,
  ShieldCheck,
  Lock,
  RotateCcw,
  X,
  AlertCircle,
  ExternalLink,
} from 'lucide-react';
import { getFullBrowserTabUrl, isGisLoaded } from '../utils/googleAuth';

interface MeterRegistryManagerProps {
  meters: MeterDefinition[];
  removedBuiltInMeters: MeterDefinition[];
  isOwner: boolean;
  currentUser: AppUser | null;
  onSignInAsOwner: () => void;
  onDirectGisSignInAsOwner?: () => void;
  ownerAuthError?: string | null;
  onDismissOwnerAuthError?: () => void;
  onOnboardMeter: (input: {
    name: string;
    category: MeterCategory;
    location: string;
    meterNumber?: string;
    notes?: string;
    targetBaselineConsumption?: number;
  }) => Promise<void>;
  onRemoveMeter: (meter: MeterDefinition) => Promise<void>;
  onRestoreMeter: (meter: MeterDefinition) => Promise<void>;
  weeklyWater: WaterWeeklyReading[];
  dailyWater: WaterDailyReading[];
  postpaidPower: ElectricityPostpaidReading[];
  prepaidTokens: ElectricityPrepaidToken[];
  onOpenQuickEntry: (category?: MeterCategory, meterId?: string) => void;
}

export const MeterRegistryManager: React.FC<MeterRegistryManagerProps> = ({
  meters,
  removedBuiltInMeters,
  isOwner,
  currentUser,
  onSignInAsOwner,
  onDirectGisSignInAsOwner,
  ownerAuthError,
  onDismissOwnerAuthError,
  onOnboardMeter,
  onRemoveMeter,
  onRestoreMeter,
  weeklyWater,
  dailyWater,
  postpaidPower,
  prepaidTokens,
  onOpenQuickEntry,
}) => {
  const [filterCategory, setFilterCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Onboarding modal state
  const [isOnboardOpen, setIsOnboardOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] = useState<MeterCategory>('water_weekly');
  const [newLocation, setNewLocation] = useState('');
  const [newMeterNumber, setNewMeterNumber] = useState('');
  const [newBaseline, setNewBaseline] = useState('');
  const [newNotes, setNewNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Inline remove confirmation state
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [busyMeterId, setBusyMeterId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const counts = useMemo(() => {
    return {
      all: meters.length,
      water_weekly: meters.filter((m) => m.category === 'water_weekly').length,
      water_daily_special: meters.filter(
        (m) => m.category === 'water_daily_special'
      ).length,
      electricity_postpaid: meters.filter(
        (m) => m.category === 'electricity_postpaid'
      ).length,
      electricity_prepaid: meters.filter(
        (m) => m.category === 'electricity_prepaid'
      ).length,
    };
  }, [meters]);

  const filteredMeters = useMemo(() => {
    return meters.filter((m) => {
      if (filterCategory !== 'all' && m.category !== filterCategory) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          m.name.toLowerCase().includes(q) ||
          (m.meterNumber && m.meterNumber.toLowerCase().includes(q)) ||
          m.location.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [meters, filterCategory, searchQuery]);

  const handleOpenOnboard = () => {
    setFormError(null);
    setNewName('');
    setNewCategory(
      filterCategory !== 'all'
        ? (filterCategory as MeterCategory)
        : 'water_weekly'
    );
    setNewLocation('');
    setNewMeterNumber('');
    setNewBaseline('');
    setNewNotes('');
    setIsOnboardOpen(true);
  };

  const handleSubmitOnboard = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedName = newName.trim();
    const trimmedLoc = newLocation.trim();
    if (!trimmedName) {
      setFormError('Meter name is required.');
      return;
    }
    if (!trimmedLoc) {
      setFormError('Station / location is required.');
      return;
    }

    const parsedBaseline = newBaseline.trim()
      ? parseFloat(newBaseline.trim())
      : undefined;
    if (
      parsedBaseline !== undefined &&
      (Number.isNaN(parsedBaseline) || parsedBaseline < 0)
    ) {
      setFormError('Target baseline must be a non-negative number.');
      return;
    }

    setIsSubmitting(true);
    try {
      await onOnboardMeter({
        name: trimmedName,
        category: newCategory,
        location: trimmedLoc,
        meterNumber: newMeterNumber.trim() || undefined,
        notes: newNotes.trim() || undefined,
        targetBaselineConsumption: parsedBaseline,
      });
      setIsOnboardOpen(false);
    } catch (err: any) {
      setFormError(err?.message || 'Failed to onboard meter.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmRemove = async (meter: MeterDefinition) => {
    setActionError(null);
    setBusyMeterId(meter.id);
    try {
      await onRemoveMeter(meter);
      setConfirmRemoveId(null);
    } catch (err: any) {
      setActionError(err?.message || 'Failed to remove meter.');
    } finally {
      setBusyMeterId(null);
    }
  };

  const handleRestore = async (meter: MeterDefinition) => {
    setActionError(null);
    setBusyMeterId(meter.id);
    try {
      await onRestoreMeter(meter);
    } catch (err: any) {
      setActionError(err?.message || 'Failed to restore meter.');
    } finally {
      setBusyMeterId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header bar */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 shadow-2xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex flex-wrap items-center gap-2">
              <span>Gathoni Park Farm Meter Registry</span>
              <span className="text-xs font-mono px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                {counts.all} Registered Points
              </span>
              {isOwner && (
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 inline-flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Owner Access
                </span>
              )}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Complete inventory of physical meters, locations, schedules, and latest dial readings
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {isOwner ? (
              <button
                type="button"
                onClick={handleOpenOnboard}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg shadow-xs transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Onboard New Meter</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onSignInAsOwner}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 dark:hover:bg-amber-900/50 border border-amber-200 dark:border-amber-800 rounded-lg transition-colors"
                title={`Sign in with owner account (${OWNER_EMAIL}) to add or remove meters`}
              >
                <Lock className="w-3.5 h-3.5" />
                <span>
                  {currentUser
                    ? 'Switch to Owner Account to Edit Fleet'
                    : 'Owner Sign-In to Add / Remove Meters'}
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Search & Category Filters */}
        <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center justify-between gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
          <div className="relative flex-1 sm:flex-none">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search meter or number..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full sm:w-64 pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-hidden"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg text-xs font-medium overflow-x-auto no-scrollbar max-w-full">
            <button
              onClick={() => setFilterCategory('all')}
              className={`px-2.5 py-1 rounded transition-colors whitespace-nowrap shrink-0 ${
                filterCategory === 'all'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs font-semibold'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
              }`}
            >
              All ({counts.all})
            </button>
            <button
              onClick={() => setFilterCategory('water_weekly')}
              className={`px-2.5 py-1 rounded transition-colors whitespace-nowrap shrink-0 ${
                filterCategory === 'water_weekly'
                  ? 'bg-white dark:bg-slate-700 text-cyan-700 dark:text-cyan-300 shadow-2xs font-semibold'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
              }`}
            >
              Water Weekly ({counts.water_weekly})
            </button>
            <button
              onClick={() => setFilterCategory('water_daily_special')}
              className={`px-2.5 py-1 rounded transition-colors whitespace-nowrap shrink-0 ${
                filterCategory === 'water_daily_special'
                  ? 'bg-white dark:bg-slate-700 text-teal-700 dark:text-teal-300 shadow-2xs font-semibold'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
              }`}
            >
              Daily TTA/WRA ({counts.water_daily_special})
            </button>
            <button
              onClick={() => setFilterCategory('electricity_postpaid')}
              className={`px-2.5 py-1 rounded transition-colors whitespace-nowrap shrink-0 ${
                filterCategory === 'electricity_postpaid'
                  ? 'bg-white dark:bg-slate-700 text-amber-700 dark:text-amber-300 shadow-2xs font-semibold'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
              }`}
            >
              Postpaid ({counts.electricity_postpaid})
            </button>
            <button
              onClick={() => setFilterCategory('electricity_prepaid')}
              className={`px-2.5 py-1 rounded transition-colors whitespace-nowrap shrink-0 ${
                filterCategory === 'electricity_prepaid'
                  ? 'bg-white dark:bg-slate-700 text-emerald-700 dark:text-emerald-300 shadow-2xs font-semibold'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
              }`}
            >
              Prepaid ({counts.electricity_prepaid})
            </button>
          </div>
        </div>

        {ownerAuthError && !isOwner && (
          <div className="p-3.5 rounded-lg bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-amber-600 mt-0.5" />
                <div>
                  <div className="font-bold">Owner sign-in could not be completed</div>
                  <div className="text-[11px] mt-0.5 leading-relaxed">{ownerAuthError}</div>
                </div>
              </div>
              {onDismissOwnerAuthError && (
                <button
                  type="button"
                  onClick={onDismissOwnerAuthError}
                  className="p-1 text-amber-700 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50 rounded"
                  aria-label="Dismiss sign-in alert"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {isGisLoaded() && onDirectGisSignInAsOwner && (
                <button
                  type="button"
                  onClick={onDirectGisSignInAsOwner}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Try Direct Google OAuth</span>
                </button>
              )}
              <a
                href={getFullBrowserTabUrl('meter_registry')}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-900 dark:text-amber-100 bg-amber-100/80 hover:bg-amber-200/80 dark:bg-amber-900/50 dark:hover:bg-amber-900 border border-amber-300 dark:border-amber-700 rounded-lg transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Open App in Full Browser Tab to Sign In</span>
              </a>
            </div>
          </div>
        )}

        {actionError && (
          <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{actionError}</span>
          </div>
        )}
      </div>

      {/* Grid of Meter Cards */}
      {filteredMeters.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-12 text-center text-xs text-slate-500 dark:text-slate-400">
          No meters match the current search or filter criteria.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredMeters.map((meter) => {
            const lastReadingInfo = findLastReadingForMeter(
              meter.id,
              weeklyWater,
              dailyWater,
              postpaidPower
            );

            const latestToken = prepaidTokens
              .filter((t) => t.meterId === meter.id)
              .sort((a, b) => b.date.localeCompare(a.date))[0];

            const isWater = meter.category.startsWith('water');
            const isCustom = !isBuiltInMeterId(meter.id);
            const isConfirmingRemove = confirmRemoveId === meter.id;
            const isBusy = busyMeterId === meter.id;

            return (
              <div
                key={meter.id}
                className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-2xs flex flex-col justify-between hover:border-slate-300 dark:hover:border-slate-700 transition-colors"
              >
                <div>
                  {/* Header line */}
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`p-1.5 rounded-lg text-xs shrink-0 ${
                          isWater
                            ? 'bg-cyan-50 dark:bg-cyan-950/60 text-cyan-700 dark:text-cyan-400'
                            : 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {isWater ? (
                          <Droplet className="w-4 h-4" />
                        ) : (
                          <Zap className="w-4 h-4" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                          {meter.name}
                        </h3>
                        {isCustom && (
                          <span className="inline-block mt-0.5 text-[10px] font-semibold px-1.5 py-0.2 rounded bg-emerald-50 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                            Owner Onboarded
                          </span>
                        )}
                      </div>
                    </div>
                    <span className="text-[11px] font-mono text-slate-400 shrink-0">
                      {meter.unit}
                    </span>
                  </div>

                  {/* Meter # if present */}
                  {meter.meterNumber && (
                    <div className="text-xs font-mono font-semibold text-emerald-700 dark:text-emerald-400 mb-1.5">
                      KPLC / Serial #: {meter.meterNumber}
                    </div>
                  )}

                  {/* Location */}
                  <div className="flex items-start gap-1.5 text-xs text-slate-600 dark:text-slate-400 mb-2">
                    <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                    <span>{meter.location}</span>
                  </div>

                  {/* Schedule info */}
                  <div className="text-[11px] text-slate-500 mb-3">
                    Schedule:{' '}
                    <span className="font-medium text-slate-700 dark:text-slate-300">
                      {meter.schedule}
                    </span>
                    {meter.notes && ` · ${meter.notes}`}
                  </div>
                </div>

                {/* Status & Actions */}
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="text-[10px] text-slate-400 block uppercase tracking-wider font-semibold">
                        Last Logged Reading
                      </span>
                      {meter.category === 'electricity_prepaid' ? (
                        latestToken ? (
                          <span className="font-mono text-xs font-bold text-slate-900 dark:text-slate-100">
                            {latestToken.date} · {latestToken.tokenUnitsKwh} kWh
                          </span>
                        ) : (
                          <span className="text-xs text-slate-400">
                            No token logs
                          </span>
                        )
                      ) : lastReadingInfo ? (
                        <span className="font-mono text-xs font-bold text-slate-900 dark:text-slate-100">
                          {formatNumber(lastReadingInfo.lastReading, 1)}{' '}
                          {meter.unit}
                          <span className="text-[11px] font-normal text-slate-400 ml-1">
                            ({lastReadingInfo.lastDate})
                          </span>
                        </span>
                      ) : (
                        <span className="text-xs text-slate-400">
                          No logs yet
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {isOwner && !isConfirmingRemove && (
                        <button
                          type="button"
                          onClick={() => setConfirmRemoveId(meter.id)}
                          disabled={isBusy}
                          className="p-1.5 text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 rounded-lg transition-colors"
                          title={`Remove ${meter.name}`}
                          aria-label={`Remove ${meter.name}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        onClick={() => onOpenQuickEntry(meter.category, meter.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 rounded-lg transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Log</span>
                      </button>
                    </div>
                  </div>

                  {/* Inline Remove Confirmation */}
                  {isOwner && isConfirmingRemove && (
                    <div className="p-2.5 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-red-800 dark:text-red-200 font-medium">
                        Remove meter from active fleet?
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => setConfirmRemoveId(null)}
                          disabled={isBusy}
                          className="px-2 py-1 rounded bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 font-semibold"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => handleConfirmRemove(meter)}
                          disabled={isBusy}
                          className="px-2 py-1 rounded bg-red-600 hover:bg-red-700 text-white font-bold disabled:opacity-60"
                        >
                          {isBusy ? 'Removing...' : 'Confirm'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Removed Built-In Meters (Owner Restore Panel) */}
      {removedBuiltInMeters.length > 0 && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider">
                Removed Standard Meters ({removedBuiltInMeters.length})
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Historical readings remain preserved. The owner can restore any standard meter back into the active fleet.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {removedBuiltInMeters.map((m) => (
              <div
                key={m.id}
                className="px-3 py-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                    {m.name}
                  </div>
                  <div className="text-[10px] text-slate-500 truncate">
                    {m.location}
                  </div>
                </div>
                {isOwner && (
                  <button
                    type="button"
                    onClick={() => handleRestore(m)}
                    disabled={busyMeterId === m.id}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 rounded border border-emerald-200 dark:border-emerald-800 shrink-0 disabled:opacity-50"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Restore</span>
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Onboard New Meter Modal */}
      {isOnboardOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl max-w-lg w-full overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Onboard New Meter
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Add a physical water or electricity meter to Gathoni Park Farm
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsOnboardOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitOnboard} className="p-5 space-y-4 text-xs">
              {formError && (
                <div className="p-2.5 rounded-lg bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Meter Name *
                </label>
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  maxLength={120}
                  placeholder="e.g. Packhouse Block B Water Meter"
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-hidden focus:ring-2 focus:ring-emerald-500/30"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Utility Category *
                  </label>
                  <select
                    value={newCategory}
                    onChange={(e) =>
                      setNewCategory(e.target.value as MeterCategory)
                    }
                    className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-hidden focus:ring-2 focus:ring-emerald-500/30"
                  >
                    <option value="water_weekly">Water Weekly (Monday m³)</option>
                    <option value="water_daily_special">
                      Daily Water (Day/Night m³)
                    </option>
                    <option value="electricity_postpaid">
                      Postpaid Power (kWh)
                    </option>
                    <option value="electricity_prepaid">
                      Prepaid Token Power (kWh)
                    </option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    KPLC / Serial Number
                  </label>
                  <input
                    type="text"
                    value={newMeterNumber}
                    onChange={(e) => setNewMeterNumber(e.target.value)}
                    maxLength={64}
                    placeholder="Optional hardware #"
                    className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-hidden focus:ring-2 focus:ring-emerald-500/30"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Station / Physical Location *
                </label>
                <input
                  type="text"
                  value={newLocation}
                  onChange={(e) => setNewLocation(e.target.value)}
                  maxLength={160}
                  placeholder="e.g. Lower Packhouse Intake Line"
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-hidden focus:ring-2 focus:ring-emerald-500/30"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Target Baseline ({newCategory.startsWith('water') ? 'm³' : 'kWh'})
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    value={newBaseline}
                    onChange={(e) => setNewBaseline(e.target.value)}
                    placeholder="Optional alert threshold"
                    className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-hidden focus:ring-2 focus:ring-emerald-500/30"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Notes
                  </label>
                  <input
                    type="text"
                    value={newNotes}
                    onChange={(e) => setNewNotes(e.target.value)}
                    maxLength={300}
                    placeholder="Optional notes"
                    className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-hidden focus:ring-2 focus:ring-emerald-500/30"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsOnboardOpen(false)}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg shadow-xs disabled:opacity-60"
                >
                  {isSubmitting ? 'Onboarding...' : 'Onboard Meter'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
