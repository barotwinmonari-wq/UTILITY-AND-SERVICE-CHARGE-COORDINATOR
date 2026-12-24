import React, { useMemo, useState } from 'react';
import {
  EbikeBooking,
  GuideProfile,
  SensoryGardenBooking,
  SensoryPosSale,
  SensoryProduct,
} from '../types';
import { EBIKE_PACKAGES } from '../data/experiencesCatalog';
import {
  computeGuidePerformance,
  exportWeeklyReportCsv,
  exportWeeklyReportPdf,
  formatKsh,
  getAvailableSunFriWeeks,
  getStockLevelStatus,
  getSundayToFridayWeekInfo,
} from '../utils/experiencesLogic';
import {
  Download,
  FileText,
  AlertTriangle,
  Link2,
} from 'lucide-react';

interface CombinedExperiencesAnalyticsProps {
  sensoryBookings: SensoryGardenBooking[];
  posSales: SensoryPosSale[];
  ebikeBookings: EbikeBooking[];
  products: SensoryProduct[];
  guides: GuideProfile[];
  onNotify: (msg: string) => void;
}

type Granularity = 'daily' | 'weekly_sun_fri' | 'monthly';
type BusinessFilter = 'combined' | 'sensory_garden' | 'limuru_ebikes';

export const CombinedExperiencesAnalytics: React.FC<
  CombinedExperiencesAnalyticsProps
> = ({
  sensoryBookings,
  posSales,
  ebikeBookings,
  products,
  guides,
  onNotify,
}) => {
  const [granularity, setGranularity] = useState<Granularity>('weekly_sun_fri');
  const [businessFilter, setBusinessFilter] =
    useState<BusinessFilter>('combined');
  const [guideTeamFilter, setGuideTeamFilter] =
    useState<BusinessFilter>('combined');

  const availableWeeks = useMemo(
    () => getAvailableSunFriWeeks(sensoryBookings, posSales, ebikeBookings),
    [sensoryBookings, posSales, ebikeBookings]
  );
  const [selectedWeekKey, setSelectedWeekKey] = useState<string>(
    () =>
      getSundayToFridayWeekInfo(new Date().toISOString().split('T')[0])
        .weekKey
  );
  const [strictSunToFriOnly, setStrictSunToFriOnly] = useState<boolean>(true);

  const selectedWeekInfo = useMemo(
    () =>
      availableWeeks.find((w) => w.weekKey === selectedWeekKey) ||
      availableWeeks[0],
    [availableWeeks, selectedWeekKey]
  );

  // Totals with zero double-counting of combo packages
  const totals = useMemo(() => {
    const sgDirect = sensoryBookings
      .filter((b) => b.status !== 'cancelled' && b.source !== 'ebike_combo')
      .reduce((acc, b) => acc + b.totalAmountKsh, 0);
    const sgPos = posSales.reduce((acc, s) => acc + s.totalAmountKsh, 0);
    const ebikeTotal = ebikeBookings
      .filter((b) => b.status !== 'cancelled')
      .reduce((acc, b) => acc + b.totalAmountKsh, 0);
    const comboCrossShare = ebikeBookings
      .filter((b) => b.status !== 'cancelled' && b.includesSensoryGardenTour)
      .reduce((acc, b) => acc + (b.sensoryCrossLinkShareKsh || 0), 0);

    const sensoryGuests = sensoryBookings
      .filter((b) => b.status !== 'cancelled')
      .reduce((acc, b) => acc + b.totalGuests, 0);
    const ebikeRiders = ebikeBookings
      .filter((b) => b.status !== 'cancelled')
      .reduce((acc, b) => acc + b.participantsCount, 0);

    return {
      sgDirect,
      sgPos,
      sensoryStandAlone: sgDirect + sgPos,
      ebikeTotal,
      comboCrossShare,
      combinedNet: sgDirect + sgPos + ebikeTotal,
      sensoryGuests,
      ebikeRiders,
    };
  }, [sensoryBookings, posSales, ebikeBookings]);

  // Time-series chart buckets
  const revenueBuckets = useMemo(() => {
    const map = new Map<
      string,
      { key: string; label: string; sensoryKsh: number; ebikeKsh: number }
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
      const next = { key, label, sensoryKsh: 0, ebikeKsh: 0 };
      map.set(key, next);
      return next;
    };

    sensoryBookings
      .filter((b) => b.status !== 'cancelled' && b.source !== 'ebike_combo')
      .forEach((b) => {
        const info = getBucket(b.visitDate);
        if (!info) return;
        ensureBucket(info.key, info.label).sensoryKsh += b.totalAmountKsh;
      });

    posSales.forEach((s) => {
      const info = getBucket(s.saleDate);
      if (!info) return;
      ensureBucket(info.key, info.label).sensoryKsh += s.totalAmountKsh;
    });

    ebikeBookings
      .filter((b) => b.status !== 'cancelled')
      .forEach((b) => {
        const info = getBucket(b.rideDate);
        if (!info) return;
        ensureBucket(info.key, info.label).ebikeKsh += b.totalAmountKsh;
      });

    const sorted = Array.from(map.values()).sort((a, b) =>
      a.key.localeCompare(b.key)
    );
    return sorted.slice(-12);
  }, [
    sensoryBookings,
    posSales,
    ebikeBookings,
    granularity,
    strictSunToFriOnly,
  ]);

  const maxBucketValue = useMemo(() => {
    let max = 1;
    revenueBuckets.forEach((b) => {
      const val =
        businessFilter === 'sensory_garden'
          ? b.sensoryKsh
          : businessFilter === 'limuru_ebikes'
            ? b.ebikeKsh
            : b.sensoryKsh + b.ebikeKsh;
      if (val > max) max = val;
    });
    return max;
  }, [revenueBuckets, businessFilter]);

  // Guide division lookup map
  const guideDivisionMap = useMemo(() => {
    const m = new Map<string, Array<'sensory_garden' | 'limuru_ebikes'>>();
    guides.forEach((g) => m.set(g.name, g.divisions));
    return m;
  }, [guides]);

  // Guide leaderboard (Sunday to Friday)
  const guideRows = useMemo(
    () =>
      computeGuidePerformance(
        guides.filter((g) => g.isActive).map((g) => g.name),
        sensoryBookings,
        posSales,
        ebikeBookings,
        { weekKey: selectedWeekKey, strictSunToFriOnly }
      ),
    [
      guides,
      sensoryBookings,
      posSales,
      ebikeBookings,
      selectedWeekKey,
      strictSunToFriOnly,
    ]
  );

  const visibleGuideRows = useMemo(() => {
    if (guideTeamFilter === 'combined') return guideRows;
    return guideRows.filter((row) => {
      const divs = guideDivisionMap.get(row.guideName);
      if (divs && divs.length > 0) {
        return divs.includes(guideTeamFilter);
      }
      if (guideTeamFilter === 'limuru_ebikes') {
        return row.ebikeSoloKsh + row.ebikeSplitKsh > 0;
      }
      return (
        row.sensoryTourSoloKsh + row.sensoryTourSplitKsh + row.posSalesKsh > 0
      );
    });
  }, [guideRows, guideTeamFilter, guideDivisionMap]);

  const maxGuideKsh = useMemo(
    () => Math.max(1, ...visibleGuideRows.map((g) => g.totalAttributedKsh)),
    [visibleGuideRows]
  );

  // Top-selling products
  const topProducts = useMemo(() => {
    const map = new Map<
      string,
      { name: string; qty: number; revenueKsh: number }
    >();
    posSales.forEach((s) => {
      s.items.forEach((item) => {
        const cur = map.get(item.productId) || {
          name: item.productName,
          qty: 0,
          revenueKsh: 0,
        };
        cur.qty += item.quantity;
        cur.revenueKsh += item.subtotalKsh;
        map.set(item.productId, cur);
      });
    });
    return Array.from(map.values())
      .sort((a, b) => b.revenueKsh - a.revenueKsh)
      .slice(0, 6);
  }, [posSales]);

  // Low-stock items
  const lowStockItems = useMemo(
    () => products.filter((p) => getStockLevelStatus(p) !== 'healthy'),
    [products]
  );

  // Popular E-Bike packages
  const topPackages = useMemo(() => {
    return EBIKE_PACKAGES.map((pkg) => {
      const matches = ebikeBookings.filter(
        (b) => b.status !== 'cancelled' && b.packageId === pkg.id
      );
      return {
        id: pkg.id,
        name: pkg.name,
        riders: matches.reduce((acc, m) => acc + m.participantsCount, 0),
        revenueKsh: matches.reduce((acc, m) => acc + m.totalAmountKsh, 0),
      };
    }).sort((a, b) => b.revenueKsh - a.revenueKsh);
  }, [ebikeBookings]);

  const filterWeekRecords = () => {
    const inWeek = (d: string) => {
      const info = getSundayToFridayWeekInfo(d);
      if (strictSunToFriOnly && info.isSaturday) return false;
      return info.weekKey === selectedWeekKey;
    };
    return {
      sg: sensoryBookings.filter((b) => inWeek(b.visitDate)),
      pos: posSales.filter((s) => inWeek(s.saleDate)),
      eb: ebikeBookings.filter((b) => inWeek(b.rideDate)),
    };
  };

  const handleExportCsv = () => {
    const { sg, pos, eb } = filterWeekRecords();
    exportWeeklyReportCsv({
      weekInfo: selectedWeekInfo,
      strictSunToFriOnly,
      guideRows,
      sgBookings: sg,
      posSales: pos,
      ebikeBookings: eb,
      products,
    });
    onNotify('Sunday–Friday Weekly CSV report downloaded.');
  };

  const handleExportPdf = async () => {
    const { sg, pos, eb } = filterWeekRecords();
    await exportWeeklyReportPdf({
      weekInfo: selectedWeekInfo,
      strictSunToFriOnly,
      includeSensoryLogo: true,
      guideRows,
      sgBookings: sg,
      posSales: pos,
      ebikeBookings: eb,
      products,
    });
    onNotify('Sunday–Friday Weekly PDF report downloaded.');
  };

  return (
    <div className="space-y-6">
      {/* Header & Export Toolbar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Consolidated Executive Analytics · Kenya Shillings (KSH)
          </div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Sensory Garden Kenya & Limuru E-Bikes Tigoni
          </h1>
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
            Combined Net Revenue
          </p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {formatKsh(totals.combinedNet)}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            De-duplicated across tours, POS & rides
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Sensory Garden (Tours + POS)
          </p>
          <p className="text-2xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-1">
            {formatKsh(totals.sensoryStandAlone)}
          </p>
          <p className="text-xs text-slate-500 font-mono tabular-nums mt-1">
            POS: {formatKsh(totals.sgPos)} · {totals.sensoryGuests} guests
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Limuru E-Bikes Tigoni
          </p>
          <p className="text-2xl font-bold font-mono tabular-nums text-sky-700 dark:text-sky-400 mt-1">
            {formatKsh(totals.ebikeTotal)}
          </p>
          <p className="text-xs text-slate-500 font-mono tabular-nums mt-1">
            {totals.ebikeRiders} total riders
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
            <Link2 className="w-3.5 h-3.5 text-sky-600" />
            <span>Combo Tour Cross-Link Share</span>
          </p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {formatKsh(totals.comboCrossShare)}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Attributed from In-Farm + Sensory combos
          </p>
        </div>
      </div>

      {/* Revenue Chart Section */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Revenue Tracking Breakdown
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Switch granularity (Daily, Sunday–Friday Weekly, Monthly) and business unit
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
                  ['combined', 'Combined'],
                  ['sensory_garden', 'Sensory Garden'],
                  ['limuru_ebikes', 'Limuru E-Bikes'],
                ] as [BusinessFilter, string][]
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setBusinessFilter(id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                    businessFilter === id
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
            No recorded bookings or POS sales yet. Register clients or log POS sales in Sensory Garden or Limuru E-Bikes to populate revenue charts.
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center gap-4 text-xs text-slate-600 dark:text-slate-400">
              {businessFilter !== 'limuru_ebikes' && (
                <div className="flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-xs bg-emerald-600 inline-block" />
                  <span>Sensory Garden (Tours + POS)</span>
                </div>
              )}
              {businessFilter !== 'sensory_garden' && (
                <div className="flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-xs bg-sky-600 inline-block" />
                  <span>Limuru E-Bikes</span>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 gap-2.5">
              {revenueBuckets.map((bucket) => {
                const sensoryPart =
                  businessFilter === 'limuru_ebikes' ? 0 : bucket.sensoryKsh;
                const ebikePart =
                  businessFilter === 'sensory_garden' ? 0 : bucket.ebikeKsh;
                const rowTotal = sensoryPart + ebikePart;
                const sensoryPct = (sensoryPart / maxBucketValue) * 100;
                const ebikePct = (ebikePart / maxBucketValue) * 100;

                return (
                  <div
                    key={bucket.key}
                    className="grid grid-cols-12 items-center gap-3 text-xs"
                  >
                    <div className="col-span-3 sm:col-span-2 font-mono tabular-nums text-slate-600 dark:text-slate-400 truncate">
                      {bucket.label}
                    </div>
                    <div className="col-span-6 sm:col-span-8 h-6 bg-slate-100 dark:bg-slate-800 rounded-md overflow-hidden flex">
                      {sensoryPart > 0 && (
                        <div
                          style={{ width: `${sensoryPct}%` }}
                          className="h-full bg-emerald-600 transition-all"
                          title={`Sensory Garden: ${formatKsh(sensoryPart)}`}
                        />
                      )}
                      {ebikePart > 0 && (
                        <div
                          style={{ width: `${ebikePct}%` }}
                          className="h-full bg-sky-600 transition-all"
                          title={`Limuru E-Bikes: ${formatKsh(ebikePart)}`}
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

      {/* Guide Performance & Insights */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Guide Weekly Leaderboard (7 cols) */}
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Guide Performance ({selectedWeekInfo.label})
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Includes solo sales and equal shares from multi-guide split tours
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg">
                {(
                  [
                    ['combined', 'All'],
                    ['sensory_garden', 'Sensory'],
                    ['limuru_ebikes', 'E-Bikes'],
                  ] as [BusinessFilter, string][]
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setGuideTeamFilter(id)}
                    className={`px-2 py-1 text-[11px] font-medium rounded-md whitespace-nowrap cursor-pointer ${
                      guideTeamFilter === id
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {label}
                  </button>
                ))}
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
          </div>

          <div className="space-y-2.5">
            {visibleGuideRows.map((g) => {
              const pct = (g.totalAttributedKsh / maxGuideKsh) * 100;
              const divs = guideDivisionMap.get(g.guideName) || [];
              const isEbike =
                divs.includes('limuru_ebikes') && !divs.includes('sensory_garden');
              const isBoth =
                divs.includes('limuru_ebikes') && divs.includes('sensory_garden');
              return (
                <div key={g.guideName} className="space-y-1">
                  <div className="flex items-center justify-between text-xs gap-2">
                    <span className="font-semibold text-slate-800 dark:text-slate-200 flex flex-wrap items-center gap-1.5">
                      <span>{g.guideName}</span>
                      <span
                        className={`text-[10px] font-medium px-1.5 py-0.5 rounded ${
                          isEbike
                            ? 'bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300'
                            : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                        }`}
                      >
                        {isBoth
                          ? 'Both Teams'
                          : isEbike
                            ? 'Limuru E-Bikes'
                            : 'Sensory Garden'}
                      </span>
                      <span className="font-normal text-slate-500">
                        ({g.tourAndSaleCount} assigned · {g.splitCount} split)
                      </span>
                    </span>
                    <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100 shrink-0">
                      {formatKsh(g.totalAttributedKsh)}
                      {g.ebikeGuidePayKsh > 0 && (
                        <span className="ml-2 text-[11px] font-semibold text-sky-700 dark:text-sky-400">
                          · Pay {formatKsh(g.ebikeGuidePayKsh)}
                        </span>
                      )}
                    </span>
                  </div>
                  <div className="h-2.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                    <div
                      style={{
                        width: `${g.totalAttributedKsh > 0 ? Math.max(4, pct) : 0}%`,
                      }}
                      className={`h-full rounded-full ${isEbike ? 'bg-sky-600' : 'bg-emerald-600'}`}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Product, Low-Stock & Package Insights (5 cols) */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Top-Selling Sensory Garden Products
            </h3>
            {topProducts.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No POS product sales recorded yet.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {topProducts.map((p) => (
                  <div
                    key={p.name}
                    className="py-2 flex items-center justify-between gap-2"
                  >
                    <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                      {p.name}
                    </span>
                    <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400 shrink-0">
                      {p.qty} sold ·{' '}
                      <strong className="text-slate-900 dark:text-slate-100">
                        {formatKsh(p.revenueKsh)}
                      </strong>
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Most Popular E-Bike Packages
            </h3>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {topPackages.map((pkg) => (
                <div
                  key={pkg.id}
                  className="py-2 flex items-center justify-between gap-2"
                >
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
              ))}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              <span>Low-Stock Inventory Warnings ({lowStockItems.length})</span>
            </h3>
            {lowStockItems.length === 0 ? (
              <p className="text-xs text-emerald-700 dark:text-emerald-400">
                All {products.length} catalog products are above their low-stock thresholds.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {lowStockItems.map((p) => (
                  <div
                    key={p.id}
                    className="py-2 flex items-center justify-between gap-2"
                  >
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      {p.name}
                    </span>
                    <span className="font-mono tabular-nums text-amber-700 dark:text-amber-400 font-semibold">
                      {p.stockQty} {p.unitLabel} left (min {p.lowStockThreshold})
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
