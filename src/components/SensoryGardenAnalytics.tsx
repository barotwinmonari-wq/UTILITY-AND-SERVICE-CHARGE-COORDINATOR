import React, { useMemo, useState } from 'react';
import {
  GuideProfile,
  SensoryGardenBooking,
  SensoryPosSale,
  SensoryProduct,
} from '../types';
import {
  computeGuidePerformance,
  exportWeeklyReportCsv,
  exportWeeklyReportPdf,
  formatKsh,
  getAvailableSunSatWeeks,
  getStockLevelStatus,
  getSundayToSaturdayWeekInfo,
} from '../utils/experiencesLogic';
import { Download, FileText, AlertTriangle, Link2 } from 'lucide-react';

interface SensoryGardenAnalyticsProps {
  bookings: SensoryGardenBooking[];
  posSales: SensoryPosSale[];
  products: SensoryProduct[];
  guides: GuideProfile[];
  onNotify: (msg: string) => void;
}

type Granularity = 'daily' | 'weekly_sun_sat' | 'monthly';
type StreamFilter = 'all' | 'tours' | 'pos';

export const SensoryGardenAnalytics: React.FC<SensoryGardenAnalyticsProps> = ({
  bookings,
  posSales,
  products,
  guides,
  onNotify,
}) => {
  const [granularity, setGranularity] = useState<Granularity>('weekly_sun_sat');
  const [streamFilter, setStreamFilter] = useState<StreamFilter>('all');

  const activeProducts = useMemo(
    () => products.filter((p) => p.isActive),
    [products]
  );

  const availableWeeks = useMemo(
    () => getAvailableSunSatWeeks(bookings, posSales, []),
    [bookings, posSales]
  );

  const [selectedWeekKey, setSelectedWeekKey] = useState<string>(
    () =>
      getSundayToSaturdayWeekInfo(new Date().toISOString().split('T')[0]).weekKey
  );

  const selectedWeekInfo = useMemo(
    () =>
      availableWeeks.find((w) => w.weekKey === selectedWeekKey) ||
      availableWeeks[0],
    [availableWeeks, selectedWeekKey]
  );

  const sensoryGuides = useMemo(
    () =>
      guides.filter((g) => g.isActive && g.divisions.includes('sensory_garden')),
    [guides]
  );

  const totals = useMemo(() => {
    const active = bookings.filter((b) => b.status !== 'cancelled');
    const directBookings = active.filter((b) => b.source !== 'ebike_combo');
    const comboBookings = active.filter((b) => b.source === 'ebike_combo');

    const directTourKsh = directBookings.reduce(
      (acc, b) => acc + b.totalAmountKsh,
      0
    );
    const posKsh = posSales.reduce((acc, s) => acc + s.totalAmountKsh, 0);
    const comboShareKsh = comboBookings.reduce(
      (acc, b) => acc + b.totalAmountKsh,
      0
    );

    const directGuests = directBookings.reduce((acc, b) => acc + b.totalGuests, 0);
    const comboGuests = comboBookings.reduce((acc, b) => acc + b.totalGuests, 0);

    return {
      directTourKsh,
      posKsh,
      totalRevenueKsh: directTourKsh + posKsh,
      comboShareKsh,
      directGuests,
      comboGuests,
      totalGuests: directGuests + comboGuests,
      directCount: directBookings.length,
      posCount: posSales.length,
    };
  }, [bookings, posSales]);

  // Time-series chart buckets
  const revenueBuckets = useMemo(() => {
    const map = new Map<
      string,
      { key: string; label: string; toursKsh: number; posKsh: number }
    >();

    const getBucket = (dateStr: string): { key: string; label: string } | null => {
      if (!dateStr) return null;
      if (granularity === 'daily') {
        return { key: dateStr, label: dateStr.slice(5) };
      }
      if (granularity === 'weekly_sun_sat') {
        const info = getSundayToSaturdayWeekInfo(dateStr);
        return {
          key: info.weekKey,
          label: `${info.sundayDate.slice(5)}–${info.saturdayDate.slice(5)}`,
        };
      }
      const ym = dateStr.slice(0, 7);
      return { key: ym, label: ym };
    };

    const ensureBucket = (key: string, label: string) => {
      const existing = map.get(key);
      if (existing) return existing;
      const next = { key, label, toursKsh: 0, posKsh: 0 };
      map.set(key, next);
      return next;
    };

    bookings
      .filter((b) => b.status !== 'cancelled' && b.source !== 'ebike_combo')
      .forEach((b) => {
        const info = getBucket(b.visitDate);
        if (!info) return;
        ensureBucket(info.key, info.label).toursKsh += b.totalAmountKsh;
      });

    posSales.forEach((s) => {
      const info = getBucket(s.saleDate);
      if (!info) return;
      ensureBucket(info.key, info.label).posKsh += s.totalAmountKsh;
    });

    return Array.from(map.values())
      .sort((a, b) => a.key.localeCompare(b.key))
      .slice(-12);
  }, [bookings, posSales, granularity]);

  const maxBucketValue = useMemo(() => {
    let max = 1;
    revenueBuckets.forEach((b) => {
      const val =
        streamFilter === 'tours'
          ? b.toursKsh
          : streamFilter === 'pos'
            ? b.posKsh
            : b.toursKsh + b.posKsh;
      if (val > max) max = val;
    });
    return max;
  }, [revenueBuckets, streamFilter]);

  // Guide leaderboard (Sunday to Saturday)
  const guideRows = useMemo(
    () =>
      computeGuidePerformance(
        sensoryGuides.map((g) => g.name),
        bookings,
        posSales,
        [],
        { weekKey: selectedWeekKey, strictSunToFriOnly: false }
      ),
    [sensoryGuides, bookings, posSales, selectedWeekKey]
  );

  const maxGuideKsh = useMemo(
    () => Math.max(1, ...guideRows.map((g) => g.totalAttributedKsh)),
    [guideRows]
  );

  // Residency mix breakdown
  const residencyMix = useMemo(() => {
    const activeDirect = bookings.filter(
      (b) => b.status !== 'cancelled' && b.source !== 'ebike_combo'
    );
    const buckets: Record<
      'resident' | 'non_resident' | 'mixed',
      { label: string; bookings: number; guests: number; revenueKsh: number }
    > = {
      resident: { label: 'Resident', bookings: 0, guests: 0, revenueKsh: 0 },
      non_resident: {
        label: 'Non-Resident',
        bookings: 0,
        guests: 0,
        revenueKsh: 0,
      },
      mixed: { label: 'Mixed Group', bookings: 0, guests: 0, revenueKsh: 0 },
    };
    activeDirect.forEach((b) => {
      const key =
        b.residencyStatus === 'mixed'
          ? 'mixed'
          : b.residencyStatus === 'non_resident'
            ? 'non_resident'
            : 'resident';
      buckets[key].bookings += 1;
      buckets[key].guests += b.totalGuests;
      buckets[key].revenueKsh += b.totalAmountKsh;
    });
    return Object.values(buckets);
  }, [bookings]);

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
    () => activeProducts.filter((p) => getStockLevelStatus(p) !== 'healthy'),
    [activeProducts]
  );

  // Payment method mix
  const paymentMix = useMemo(() => {
    const map = new Map<string, { method: string; count: number; totalKsh: number }>();
    const add = (method: string, amount: number) => {
      const cur = map.get(method) || { method, count: 0, totalKsh: 0 };
      cur.count += 1;
      cur.totalKsh += amount;
      map.set(method, cur);
    };
    bookings
      .filter((b) => b.status !== 'cancelled' && b.source !== 'ebike_combo')
      .forEach((b) => add(b.paymentMethod, b.totalAmountKsh));
    posSales.forEach((s) => add(s.paymentMethod, s.totalAmountKsh));
    return Array.from(map.values()).sort((a, b) => b.totalKsh - a.totalKsh);
  }, [bookings, posSales]);

  const filterWeekRecords = () => {
    const inWeek = (d: string) => {
      const info = getSundayToSaturdayWeekInfo(d);
      return info.weekKey === selectedWeekKey;
    };
    return {
      sg: bookings.filter((b) => inWeek(b.visitDate)),
      pos: posSales.filter((s) => inWeek(s.saleDate)),
    };
  };

  const handleExportCsv = () => {
    const { sg, pos } = filterWeekRecords();
    exportWeeklyReportCsv({
      weekInfo: selectedWeekInfo,
      strictSunToFriOnly: false,
      weekCycle: 'sun_sat',
      guideRows,
      sgBookings: sg,
      posSales: pos,
      ebikeBookings: [],
      products: activeProducts,
    });
    onNotify('Sensory Garden Weekly (Sun–Sat) CSV report downloaded.');
  };

  const handleExportPdf = async () => {
    const { sg, pos } = filterWeekRecords();
    await exportWeeklyReportPdf({
      weekInfo: selectedWeekInfo,
      strictSunToFriOnly: false,
      weekCycle: 'sun_sat',
      includeSensoryLogo: true,
      guideRows,
      sgBookings: sg,
      posSales: pos,
      ebikeBookings: [],
      products: activeProducts,
    });
    onNotify('Sensory Garden Weekly (Sun–Sat) PDF report downloaded.');
  };

  return (
    <div className="space-y-6">
      {/* Header & Export Toolbar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Sensory Garden Analytics · Kenya Shillings (KSH)
          </div>
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Sensory Garden Kenya Performance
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
            <span>Export CSV (Sun–Sat)</span>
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
            Total Sensory Revenue
          </p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {formatKsh(totals.totalRevenueKsh)}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Direct farm tours + POS sales
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Direct Farm Tours
          </p>
          <p className="text-2xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-1">
            {formatKsh(totals.directTourKsh)}
          </p>
          <p className="text-xs text-slate-500 font-mono tabular-nums mt-1">
            {totals.directCount} bookings · {totals.directGuests} guests
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            POS Product Sales
          </p>
          <p className="text-2xl font-bold font-mono tabular-nums text-teal-700 dark:text-teal-400 mt-1">
            {formatKsh(totals.posKsh)}
          </p>
          <p className="text-xs text-slate-500 font-mono tabular-nums mt-1">
            {totals.posCount} receipts · {activeProducts.length} active items
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
            <Link2 className="w-3.5 h-3.5 text-sky-600" />
            <span>E-Bike Combo Share</span>
          </p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {formatKsh(totals.comboShareKsh)}
          </p>
          <p className="text-xs text-slate-500 font-mono tabular-nums mt-1">
            {totals.comboGuests} cross-linked combo guests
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
              Switch granularity (Daily, Sunday–Saturday Weekly, Monthly) and stream
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              {(
                [
                  ['daily', 'Daily'],
                  ['weekly_sun_sat', 'Weekly (Sun–Sat)'],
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
                  ['all', 'All'],
                  ['tours', 'Farm Tours'],
                  ['pos', 'POS Products'],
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
            No Sensory Garden bookings or POS sales recorded yet. Check in clients or log POS sales to populate charts.
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center gap-4 text-xs text-slate-600 dark:text-slate-400">
              {streamFilter !== 'pos' && (
                <div className="flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-xs bg-emerald-600 inline-block" />
                  <span>Direct Farm Tours</span>
                </div>
              )}
              {streamFilter !== 'tours' && (
                <div className="flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-xs bg-teal-500 inline-block" />
                  <span>POS Product Sales</span>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 gap-2.5">
              {revenueBuckets.map((bucket) => {
                const toursPart = streamFilter === 'pos' ? 0 : bucket.toursKsh;
                const posPart = streamFilter === 'tours' ? 0 : bucket.posKsh;
                const rowTotal = toursPart + posPart;
                const toursPct = (toursPart / maxBucketValue) * 100;
                const posPct = (posPart / maxBucketValue) * 100;

                return (
                  <div
                    key={bucket.key}
                    className="grid grid-cols-12 items-center gap-3 text-xs"
                  >
                    <div className="col-span-3 sm:col-span-2 font-mono tabular-nums text-slate-600 dark:text-slate-400 truncate">
                      {bucket.label}
                    </div>
                    <div className="col-span-6 sm:col-span-8 h-6 bg-slate-100 dark:bg-slate-800 rounded-md overflow-hidden flex">
                      {toursPart > 0 && (
                        <div
                          style={{ width: `${toursPct}%` }}
                          className="h-full bg-emerald-600 transition-all"
                          title={`Farm Tours: ${formatKsh(toursPart)}`}
                        />
                      )}
                      {posPart > 0 && (
                        <div
                          style={{ width: `${posPct}%` }}
                          className="h-full bg-teal-500 transition-all"
                          title={`POS Sales: ${formatKsh(posPart)}`}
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

      {/* Guide Performance & Product / Residency Insights */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Guide Performance ({selectedWeekInfo.label})
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Sensory Garden solo tours, split tour shares, and POS sales attribution
                </p>
              </div>
            </div>

            <div className="space-y-2.5">
              {guideRows.map((g) => {
                const pct = (g.totalAttributedKsh / maxGuideKsh) * 100;
                return (
                  <div key={g.guideName} className="space-y-1">
                    <div className="flex items-center justify-between text-xs gap-2">
                      <span className="font-semibold text-slate-800 dark:text-slate-200">
                        {g.guideName}{' '}
                        <span className="font-normal text-slate-500">
                          ({g.tourAndSaleCount} assigned · {g.splitCount} split)
                        </span>
                      </span>
                      <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100 shrink-0">
                        {formatKsh(g.totalAttributedKsh)}
                        {g.posSalesKsh > 0 && (
                          <span className="ml-2 text-[11px] font-medium text-teal-700 dark:text-teal-400">
                            · POS {formatKsh(g.posSalesKsh)}
                          </span>
                        )}
                      </span>
                    </div>
                    <div className="h-2.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                      <div
                        style={{
                          width: `${g.totalAttributedKsh > 0 ? Math.max(4, pct) : 0}%`,
                        }}
                        className="h-full rounded-full bg-emerald-600"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Residency Mix (Direct Farm Tours)
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {residencyMix.map((tier) => (
                <div
                  key={tier.label}
                  className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40"
                >
                  <p className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    {tier.label}
                  </p>
                  <p className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
                    {formatKsh(tier.revenueKsh)}
                  </p>
                  <p className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                    {tier.bookings} booking(s) · {tier.guests} guest(s)
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Top-Selling Products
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
              Payment Method Breakdown
            </h3>
            {paymentMix.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No payments recorded yet.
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

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              <span>Low-Stock Warnings ({lowStockItems.length})</span>
            </h3>
            {lowStockItems.length === 0 ? (
              <p className="text-xs text-emerald-700 dark:text-emerald-400">
                All {activeProducts.length} active catalog products are above their low-stock thresholds.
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
