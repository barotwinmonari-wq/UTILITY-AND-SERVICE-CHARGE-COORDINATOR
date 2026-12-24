import React, { useMemo, useState } from 'react';
import { EbikeBooking, GuideProfile } from '../types';
import { EBIKE_PACKAGES } from '../data/experiencesCatalog';
import {
  computeGuidePerformance,
  exportWeeklyReportCsv,
  exportWeeklyReportPdf,
  formatKsh,
  getAvailableSunFriWeeks,
  getSundayToFridayWeekInfo,
  isEbikeTigoniPremiumGuide,
} from '../utils/experiencesLogic';
import { Download, FileText, Link2 } from 'lucide-react';

interface LimuruEbikesAnalyticsProps {
  ebikeBookings: EbikeBooking[];
  guides: GuideProfile[];
  onNotify: (msg: string) => void;
}

type Granularity = 'daily' | 'weekly_sun_fri' | 'monthly';
type StreamFilter = 'all' | 'solo_trails' | 'sensory_combo';

export const LimuruEbikesAnalytics: React.FC<LimuruEbikesAnalyticsProps> = ({
  ebikeBookings,
  guides,
  onNotify,
}) => {
  const [granularity, setGranularity] = useState<Granularity>('weekly_sun_fri');
  const [streamFilter, setStreamFilter] = useState<StreamFilter>('all');
  const [strictSunToFriOnly, setStrictSunToFriOnly] = useState<boolean>(true);

  const availableWeeks = useMemo(
    () => getAvailableSunFriWeeks([], [], ebikeBookings),
    [ebikeBookings]
  );

  const [selectedWeekKey, setSelectedWeekKey] = useState<string>(
    () =>
      getSundayToFridayWeekInfo(new Date().toISOString().split('T')[0]).weekKey
  );

  const selectedWeekInfo = useMemo(
    () =>
      availableWeeks.find((w) => w.weekKey === selectedWeekKey) ||
      availableWeeks[0],
    [availableWeeks, selectedWeekKey]
  );

  const ebikeGuides = useMemo(
    () =>
      guides.filter((g) => g.isActive && g.divisions.includes('limuru_ebikes')),
    [guides]
  );

  const guideRows = useMemo(
    () =>
      computeGuidePerformance(
        ebikeGuides.map((g) => g.name),
        [],
        [],
        ebikeBookings,
        { weekKey: selectedWeekKey, strictSunToFriOnly }
      ),
    [ebikeGuides, ebikeBookings, selectedWeekKey, strictSunToFriOnly]
  );

  const maxGuideKsh = useMemo(
    () => Math.max(1, ...guideRows.map((g) => g.totalAttributedKsh)),
    [guideRows]
  );

  const totals = useMemo(() => {
    const active = ebikeBookings.filter((b) => b.status !== 'cancelled');
    const totalRevenueKsh = active.reduce((acc, b) => acc + b.totalAmountKsh, 0);
    const totalRiders = active.reduce((acc, b) => acc + b.participantsCount, 0);
    const comboBookings = active.filter((b) => b.includesSensoryGardenTour);
    const comboCrossShareKsh = comboBookings.reduce(
      (acc, b) => acc + (b.sensoryCrossLinkShareKsh || 0),
      0
    );
    const weeklyGuidePayKsh = guideRows.reduce(
      (acc, row) => acc + row.ebikeGuidePayKsh,
      0
    );
    const weeklyRidesAssigned = guideRows.reduce(
      (acc, row) => acc + row.ebikeRideCount,
      0
    );

    return {
      totalRevenueKsh,
      totalRiders,
      activeBookings: active.length,
      comboCount: comboBookings.length,
      comboCrossShareKsh,
      weeklyGuidePayKsh,
      weeklyRidesAssigned,
    };
  }, [ebikeBookings, guideRows]);

  // Time-series chart buckets
  const revenueBuckets = useMemo(() => {
    const map = new Map<
      string,
      { key: string; label: string; trailKsh: number; comboKsh: number }
    >();

    const getBucket = (dateStr: string): { key: string; label: string } | null => {
      if (!dateStr) return null;
      if (granularity === 'daily') {
        return { key: dateStr, label: dateStr.slice(5) };
      }
      if (granularity === 'weekly_sun_fri') {
        const info = getSundayToFridayWeekInfo(dateStr);
        if (strictSunToFriOnly && info.isSaturday) return null;
        return {
          key: info.weekKey,
          label: `${info.sundayDate.slice(5)}–${info.fridayDate.slice(5)}`,
        };
      }
      const ym = dateStr.slice(0, 7);
      return { key: ym, label: ym };
    };

    const ensureBucket = (key: string, label: string) => {
      const existing = map.get(key);
      if (existing) return existing;
      const next = { key, label, trailKsh: 0, comboKsh: 0 };
      map.set(key, next);
      return next;
    };

    ebikeBookings
      .filter((b) => b.status !== 'cancelled')
      .forEach((b) => {
        const info = getBucket(b.rideDate);
        if (!info) return;
        const bucket = ensureBucket(info.key, info.label);
        if (b.includesSensoryGardenTour) {
          bucket.comboKsh += b.totalAmountKsh;
        } else {
          bucket.trailKsh += b.totalAmountKsh;
        }
      });

    return Array.from(map.values())
      .sort((a, b) => a.key.localeCompare(b.key))
      .slice(-12);
  }, [ebikeBookings, granularity, strictSunToFriOnly]);

  const maxBucketValue = useMemo(() => {
    let max = 1;
    revenueBuckets.forEach((b) => {
      const val =
        streamFilter === 'solo_trails'
          ? b.trailKsh
          : streamFilter === 'sensory_combo'
            ? b.comboKsh
            : b.trailKsh + b.comboKsh;
      if (val > max) max = val;
    });
    return max;
  }, [revenueBuckets, streamFilter]);

  // Package popularity
  const topPackages = useMemo(() => {
    const active = ebikeBookings.filter((b) => b.status !== 'cancelled');
    return EBIKE_PACKAGES.map((pkg) => {
      const matches = active.filter((b) => b.packageId === pkg.id);
      return {
        id: pkg.id,
        name: pkg.name,
        bookings: matches.length,
        riders: matches.reduce((acc, m) => acc + m.participantsCount, 0),
        revenueKsh: matches.reduce((acc, m) => acc + m.totalAmountKsh, 0),
      };
    }).sort((a, b) => b.revenueKsh - a.revenueKsh);
  }, [ebikeBookings]);

  const maxPackageRev = useMemo(
    () => Math.max(1, ...topPackages.map((p) => p.revenueKsh)),
    [topPackages]
  );

  // Payment method mix
  const paymentMix = useMemo(() => {
    const map = new Map<string, { method: string; count: number; totalKsh: number }>();
    ebikeBookings
      .filter((b) => b.status !== 'cancelled')
      .forEach((b) => {
        const cur = map.get(b.paymentMethod) || {
          method: b.paymentMethod,
          count: 0,
          totalKsh: 0,
        };
        cur.count += 1;
        cur.totalKsh += b.totalAmountKsh;
        map.set(b.paymentMethod, cur);
      });
    return Array.from(map.values()).sort((a, b) => b.totalKsh - a.totalKsh);
  }, [ebikeBookings]);

  const filterWeekBookings = () =>
    ebikeBookings.filter((b) => {
      const info = getSundayToFridayWeekInfo(b.rideDate);
      if (strictSunToFriOnly && info.isSaturday) return false;
      return info.weekKey === selectedWeekKey;
    });

  const handleExportCsv = () => {
    exportWeeklyReportCsv({
      weekInfo: selectedWeekInfo,
      strictSunToFriOnly,
      guideRows,
      sgBookings: [],
      posSales: [],
      ebikeBookings: filterWeekBookings(),
      products: [],
    });
    onNotify('Limuru E-Bikes Weekly CSV report downloaded.');
  };

  const handleExportPdf = async () => {
    await exportWeeklyReportPdf({
      weekInfo: selectedWeekInfo,
      strictSunToFriOnly,
      includeSensoryLogo: false,
      includeEbikeLogo: true,
      guideRows,
      sgBookings: [],
      posSales: [],
      ebikeBookings: filterWeekBookings(),
      products: [],
    });
    onNotify('Limuru E-Bikes Weekly PDF report downloaded.');
  };

  return (
    <div className="space-y-6">
      {/* Header & Export Toolbar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Limuru E-Bikes Analytics · Kenya Shillings (KSH)
          </div>
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Limuru E-Bikes Tigoni Performance
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedWeekKey}
            onChange={(e) => setSelectedWeekKey(e.target.value)}
            className="px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
          >
            {availableWeeks.map((w) => (
              <option key={w.weekKey} value={w.weekKey}>
                {w.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV (Sun–Fri)</span>
          </button>

          <button
            type="button"
            onClick={handleExportPdf}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg whitespace-nowrap cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Export PDF Report</span>
          </button>
        </div>
      </div>

      {/* Top KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Total E-Bike Revenue
          </p>
          <p className="text-2xl font-bold font-mono tabular-nums text-sky-700 dark:text-sky-400 mt-1">
            {formatKsh(totals.totalRevenueKsh)}
          </p>
          <p className="text-xs text-slate-500 font-mono tabular-nums mt-1">
            {totals.activeBookings} active bookings
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Total Riders
          </p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {totals.totalRiders}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Across all flat-rate trail packages
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Weekly Guide Ride Pay
          </p>
          <p className="text-2xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-1">
            {formatKsh(totals.weeklyGuidePayKsh)}
          </p>
          <p className="text-xs text-slate-500 font-mono tabular-nums mt-1">
            {totals.weeklyRidesAssigned} guide ride(s) · KSH 250 / 500 Tigoni
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
            <Link2 className="w-3.5 h-3.5 text-sky-600" />
            <span>Sensory Combo Cross-Link</span>
          </p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {formatKsh(totals.comboCrossShareKsh)}
          </p>
          <p className="text-xs text-slate-500 font-mono tabular-nums mt-1">
            {totals.comboCount} linked combo ride(s)
          </p>
        </div>
      </div>

      {/* Revenue Chart Section */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Revenue Tracking Breakdown
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Switch granularity (Daily, Sunday–Friday Weekly, Monthly) and package type
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              {(
                [
                  ['daily', 'Daily'],
                  ['weekly_sun_fri', 'Weekly (Sun–Fri)'],
                  ['monthly', 'Monthly'],
                ] as [Granularity, string][]
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setGranularity(id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                    granularity === id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="inline-flex p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              {(
                [
                  ['all', 'All Rides'],
                  ['solo_trails', 'Trail Rides'],
                  ['sensory_combo', 'Sensory Combo'],
                ] as [StreamFilter, string][]
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setStreamFilter(id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                    streamFilter === id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {revenueBuckets.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
            No Limuru E-Bikes bookings recorded yet. Register trail rides to populate revenue charts.
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center gap-4 text-xs text-slate-600 dark:text-slate-400">
              {streamFilter !== 'sensory_combo' && (
                <div className="flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-xs bg-sky-600 inline-block" />
                  <span>Trail Rides</span>
                </div>
              )}
              {streamFilter !== 'solo_trails' && (
                <div className="flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-xs bg-indigo-500 inline-block" />
                  <span>In-Farm + Sensory Combos</span>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 gap-2.5">
              {revenueBuckets.map((bucket) => {
                const trailPart =
                  streamFilter === 'sensory_combo' ? 0 : bucket.trailKsh;
                const comboPart =
                  streamFilter === 'solo_trails' ? 0 : bucket.comboKsh;
                const rowTotal = trailPart + comboPart;
                const trailPct = (trailPart / maxBucketValue) * 100;
                const comboPct = (comboPart / maxBucketValue) * 100;

                return (
                  <div
                    key={bucket.key}
                    className="grid grid-cols-12 items-center gap-3 text-xs"
                  >
                    <div className="col-span-3 sm:col-span-2 font-mono tabular-nums text-slate-600 dark:text-slate-400 truncate">
                      {bucket.label}
                    </div>
                    <div className="col-span-6 sm:col-span-8 h-6 bg-slate-100 dark:bg-slate-800 rounded-md overflow-hidden flex">
                      {trailPart > 0 && (
                        <div
                          style={{ width: `${trailPct}%` }}
                          className="h-full bg-sky-600 transition-all"
                          title={`Trail Rides: ${formatKsh(trailPart)}`}
                        />
                      )}
                      {comboPart > 0 && (
                        <div
                          style={{ width: `${comboPct}%` }}
                          className="h-full bg-indigo-500 transition-all"
                          title={`Sensory Combos: ${formatKsh(comboPart)}`}
                        />
                      )}
                    </div>
                    <div className="col-span-3 sm:col-span-2 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                      {formatKsh(rowTotal)}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Guide Performance & Package Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Guide Performance & Ride Pay ({selectedWeekInfo.label})
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Standard KSH 250 / ride · Okoth & Monari earn KSH 500 on Tigoni Trail
              </p>
            </div>
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={strictSunToFriOnly}
                onChange={(e) => setStrictSunToFriOnly(e.target.checked)}
                className="rounded border-slate-300 text-emerald-700"
              />
              <span>Strict Sun–Fri</span>
            </label>
          </div>

          <div className="space-y-2.5">
            {guideRows.map((g) => {
              const pct = (g.totalAttributedKsh / maxGuideKsh) * 100;
              return (
                <div key={g.guideName} className="space-y-1">
                  <div className="flex items-center justify-between text-xs gap-2">
                    <span className="font-semibold text-slate-800 dark:text-slate-200 flex flex-wrap items-center gap-1.5">
                      <span>{g.guideName}</span>
                      {isEbikeTigoniPremiumGuide(g.guideName) && (
                        <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300">
                          Tigoni KSH 500
                        </span>
                      )}
                      <span className="font-normal text-slate-500">
                        ({g.ebikeRideCount} ride(s) · {g.splitCount} split)
                      </span>
                    </span>
                    <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100 shrink-0">
                      {formatKsh(g.totalAttributedKsh)}
                      <span className="ml-2 text-[11px] font-semibold text-sky-700 dark:text-sky-400">
                        · Pay {formatKsh(g.ebikeGuidePayKsh)}
                      </span>
                    </span>
                  </div>
                  <div className="h-2.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                    <div
                      style={{
                        width: `${g.totalAttributedKsh > 0 ? Math.max(4, pct) : 0}%`,
                      }}
                      className="h-full rounded-full bg-sky-600"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Package Popularity & Revenue
            </h3>
            <div className="space-y-3 text-xs">
              {topPackages.map((pkg) => {
                const pct = (pkg.revenueKsh / maxPackageRev) * 100;
                return (
                  <div key={pkg.id} className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                        {pkg.name}
                      </span>
                      <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400 shrink-0">
                        {pkg.riders} riders ·{' '}
                        <strong className="text-slate-900 dark:text-slate-100">
                          {formatKsh(pkg.revenueKsh)}
                        </strong>
                      </span>
                    </div>
                    <div className="h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                      <div
                        style={{
                          width: `${pkg.revenueKsh > 0 ? Math.max(4, pct) : 0}%`,
                        }}
                        className="h-full rounded-full bg-sky-500"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Payment Method Breakdown
            </h3>
            {paymentMix.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No ride payments recorded yet.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {paymentMix.map((pm) => (
                  <div
                    key={pm.method}
                    className="py-2 flex items-center justify-between gap-2"
                  >
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      {pm.method} ({pm.count})
                    </span>
                    <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                      {formatKsh(pm.totalKsh)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
