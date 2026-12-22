import React, { useMemo, useState } from 'react';
import {
  ElectricityPostpaidReading,
  ElectricityPrepaidToken,
  MeterDefinition,
  WaterDailyReading,
  WaterWeeklyReading,
} from '../types';
import { DEFAULT_WATER_RATE_PER_M3 } from '../data/meterCatalog';
import {
  computeUtilityTotals,
  detectAnomalies,
  formatKsh,
  formatNumber,
} from '../utils/calculations';
import { AlertTriangle, Download, FileText } from 'lucide-react';

interface UtilityAnalyticsProps {
  meters: MeterDefinition[];
  weeklyWater: WaterWeeklyReading[];
  dailyWater: WaterDailyReading[];
  postpaidPower: ElectricityPostpaidReading[];
  prepaidTokens: ElectricityPrepaidToken[];
  onExportExcel: () => void;
  onOpenReport: () => void;
}

type Granularity = 'daily' | 'weekly' | 'monthly';
type UtilityCategoryFilter = 'combined' | 'water' | 'power';

function getWeekStartKey(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y || 2026, (m || 1) - 1, d || 1));
  const dow = dt.getUTCDay();
  const diffToMon = dow === 0 ? -6 : 1 - dow;
  dt.setUTCDate(dt.getUTCDate() + diffToMon);
  return dt.toISOString().slice(0, 10);
}

export const UtilityAnalytics: React.FC<UtilityAnalyticsProps> = ({
  meters,
  weeklyWater,
  dailyWater,
  postpaidPower,
  prepaidTokens,
  onExportExcel,
  onOpenReport,
}) => {
  const [granularity, setGranularity] = useState<Granularity>('monthly');
  const [categoryFilter, setCategoryFilter] =
    useState<UtilityCategoryFilter>('combined');
  const [meterListFilter, setMeterListFilter] =
    useState<UtilityCategoryFilter>('combined');

  const totals = useMemo(
    () =>
      computeUtilityTotals(
        weeklyWater,
        dailyWater,
        postpaidPower,
        prepaidTokens
      ),
    [weeklyWater, dailyWater, postpaidPower, prepaidTokens]
  );

  const anomalies = useMemo(
    () => detectAnomalies(weeklyWater, dailyWater, postpaidPower),
    [weeklyWater, dailyWater, postpaidPower]
  );

  const spendBuckets = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        label: string;
        waterKsh: number;
        powerKsh: number;
        waterM3: number;
        powerKwh: number;
      }
    >();

    const getBucket = (dateStr: string) => {
      if (!dateStr) return null;
      if (granularity === 'daily') {
        return { key: dateStr, label: dateStr.slice(5) };
      }
      if (granularity === 'weekly') {
        const wk = getWeekStartKey(dateStr);
        return { key: wk, label: `Wk ${wk.slice(5)}` };
      }
      const ym = dateStr.slice(0, 7);
      return { key: ym, label: ym };
    };

    const ensureBucket = (key: string, label: string) => {
      const existing = map.get(key);
      if (existing) return existing;
      const next = {
        key,
        label,
        waterKsh: 0,
        powerKsh: 0,
        waterM3: 0,
        powerKwh: 0,
      };
      map.set(key, next);
      return next;
    };

    weeklyWater.forEach((r) => {
      const info = getBucket(r.date);
      if (!info) return;
      const b = ensureBucket(info.key, info.label);
      b.waterM3 += r.consumption || 0;
      b.waterKsh += (r.consumption || 0) * DEFAULT_WATER_RATE_PER_M3;
    });

    dailyWater.forEach((r) => {
      const info = getBucket(r.date);
      if (!info) return;
      const b = ensureBucket(info.key, info.label);
      b.waterM3 += r.totalConsumption || 0;
      b.waterKsh += (r.totalConsumption || 0) * DEFAULT_WATER_RATE_PER_M3;
    });

    postpaidPower.forEach((r) => {
      const info = getBucket(r.date);
      if (!info) return;
      const b = ensureBucket(info.key, info.label);
      b.powerKwh += r.consumption || 0;
      b.powerKsh += r.billAmountKsh || 0;
    });

    prepaidTokens.forEach((r) => {
      const info = getBucket(r.date);
      if (!info) return;
      const b = ensureBucket(info.key, info.label);
      b.powerKwh += r.tokenUnitsKwh || 0;
      b.powerKsh += r.grossAmountKsh || 0;
    });

    return Array.from(map.values())
      .sort((a, b) => a.key.localeCompare(b.key))
      .slice(-12);
  }, [weeklyWater, dailyWater, postpaidPower, prepaidTokens, granularity]);

  const maxBucketValue = useMemo(() => {
    let max = 1;
    spendBuckets.forEach((b) => {
      const val =
        categoryFilter === 'water'
          ? b.waterKsh
          : categoryFilter === 'power'
            ? b.powerKsh
            : b.waterKsh + b.powerKsh;
      if (val > max) max = val;
    });
    return max;
  }, [spendBuckets, categoryFilter]);

  const meterLeaderboard = useMemo(() => {
    const map = new Map<
      string,
      {
        meterId: string;
        meterName: string;
        group: 'water' | 'power';
        categoryLabel: string;
        volume: number;
        unit: string;
        costKsh: number;
        count: number;
      }
    >();

    const meterById = new Map(meters.map((m) => [m.id, m]));

    const ensure = (
      meterId: string,
      group: 'water' | 'power',
      categoryLabel: string,
      unit: string
    ) => {
      const existing = map.get(meterId);
      if (existing) return existing;
      const m = meterById.get(meterId);
      const next = {
        meterId,
        meterName: m?.name || meterId,
        group,
        categoryLabel,
        volume: 0,
        unit,
        costKsh: 0,
        count: 0,
      };
      map.set(meterId, next);
      return next;
    };

    weeklyWater.forEach((r) => {
      const row = ensure(r.meterId, 'water', 'Weekly Water', 'm³');
      row.volume += r.consumption || 0;
      row.costKsh += (r.consumption || 0) * DEFAULT_WATER_RATE_PER_M3;
      row.count += 1;
    });

    dailyWater.forEach((r) => {
      const row = ensure(r.meterId, 'water', 'Daily Water', 'm³');
      row.volume += r.totalConsumption || 0;
      row.costKsh += (r.totalConsumption || 0) * DEFAULT_WATER_RATE_PER_M3;
      row.count += 1;
    });

    postpaidPower.forEach((r) => {
      const row = ensure(r.meterId, 'power', 'Postpaid Power', 'kWh');
      row.volume += r.consumption || 0;
      row.costKsh += r.billAmountKsh || 0;
      row.count += 1;
    });

    prepaidTokens.forEach((r) => {
      const row = ensure(r.meterId, 'power', 'Prepaid Tokens', 'kWh');
      row.volume += r.tokenUnitsKwh || 0;
      row.costKsh += r.grossAmountKsh || 0;
      row.count += 1;
    });

    return Array.from(map.values())
      .filter((row) =>
        meterListFilter === 'combined' ? true : row.group === meterListFilter
      )
      .sort((a, b) => b.costKsh - a.costKsh);
  }, [meters, weeklyWater, dailyWater, postpaidPower, prepaidTokens, meterListFilter]);

  const maxMeterCost = useMemo(
    () => Math.max(1, ...meterLeaderboard.map((m) => m.costKsh)),
    [meterLeaderboard]
  );

  const categorySummary = useMemo(
    () => [
      {
        label: 'Weekly Water Meters',
        metric: `${formatNumber(totals.totalWaterWeeklyM3, 1)} m³`,
        costKsh: totals.totalWaterWeeklyM3 * DEFAULT_WATER_RATE_PER_M3,
        count: weeklyWater.length,
      },
      {
        label: 'Daily Water (TTA / WRA)',
        metric: `${formatNumber(totals.totalWaterDailyM3, 1)} m³`,
        costKsh: totals.totalWaterDailyM3 * DEFAULT_WATER_RATE_PER_M3,
        count: dailyWater.length,
      },
      {
        label: 'Postpaid Electricity',
        metric: `${formatNumber(totals.totalPostpaidKwh, 1)} kWh`,
        costKsh: totals.totalPostpaidCostKsh,
        count: postpaidPower.length,
      },
      {
        label: 'Prepaid Electricity Tokens',
        metric: `${formatNumber(totals.totalPrepaidUnitsKwh, 1)} kWh`,
        costKsh: totals.totalPrepaidGrossKsh,
        count: prepaidTokens.length,
      },
    ],
    [totals, weeklyWater.length, dailyWater.length, postpaidPower.length, prepaidTokens.length]
  );

  return (
    <div className="space-y-6">
      {/* Header & Export Toolbar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Utility Infrastructure Analytics · Kenya Shillings (KSH)
          </div>
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Water & Electricity Consumption Analytics
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onExportExcel}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Excel (.xlsx)</span>
          </button>

          <button
            type="button"
            onClick={onOpenReport}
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
            Total Utility Spend
          </p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {formatKsh(totals.combinedTotalCostKsh)}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Water est. + Postpaid + Prepaid tokens
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Water Consumption & Cost
          </p>
          <p className="text-2xl font-bold font-mono tabular-nums text-cyan-700 dark:text-cyan-400 mt-1">
            {formatKsh(totals.estimatedWaterCostKsh)}
          </p>
          <p className="text-xs text-slate-500 font-mono tabular-nums mt-1">
            {formatNumber(totals.totalWaterM3, 1)} m³ total draw
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Electricity Spend & Units
          </p>
          <p className="text-2xl font-bold font-mono tabular-nums text-amber-700 dark:text-amber-400 mt-1">
            {formatKsh(totals.totalElectricityCostKsh)}
          </p>
          <p className="text-xs text-slate-500 font-mono tabular-nums mt-1">
            {formatNumber(totals.totalElectricityKwh, 1)} kWh consumed
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
            <span>Flagged Outlier Events</span>
          </p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {anomalies.length}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Across {meters.length} active utility meters
          </p>
        </div>
      </div>

      {/* Spend & Consumption Chart */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Utility Spend Tracking Breakdown
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Switch granularity (Daily, Weekly, Monthly) and utility category
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              {(
                [
                  ['daily', 'Daily'],
                  ['weekly', 'Weekly'],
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
                  ['water', 'Water'],
                  ['power', 'Electricity'],
                ] as [UtilityCategoryFilter, string][]
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setCategoryFilter(id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                    categoryFilter === id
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

        {spendBuckets.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
            No utility readings recorded yet. Log water or electricity readings to populate analytics.
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center gap-4 text-xs text-slate-600 dark:text-slate-400">
              {categoryFilter !== 'power' && (
                <div className="flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-xs bg-cyan-600 inline-block" />
                  <span>Water (Est. KSh)</span>
                </div>
              )}
              {categoryFilter !== 'water' && (
                <div className="flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-xs bg-amber-500 inline-block" />
                  <span>Electricity (Postpaid + Prepaid)</span>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 gap-2.5">
              {spendBuckets.map((bucket) => {
                const waterPart =
                  categoryFilter === 'power' ? 0 : bucket.waterKsh;
                const powerPart =
                  categoryFilter === 'water' ? 0 : bucket.powerKsh;
                const rowTotal = waterPart + powerPart;
                const waterPct = (waterPart / maxBucketValue) * 100;
                const powerPct = (powerPart / maxBucketValue) * 100;

                return (
                  <div
                    key={bucket.key}
                    className="grid grid-cols-12 items-center gap-3 text-xs"
                  >
                    <div className="col-span-3 sm:col-span-2 font-mono tabular-nums text-slate-600 dark:text-slate-400 truncate">
                      {bucket.label}
                    </div>
                    <div className="col-span-6 sm:col-span-8 h-6 bg-slate-100 dark:bg-slate-800 rounded-md overflow-hidden flex">
                      {waterPart > 0 && (
                        <div
                          style={{ width: `${waterPct}%` }}
                          className="h-full bg-cyan-600 transition-all"
                          title={`Water: ${formatKsh(waterPart)} (${formatNumber(bucket.waterM3, 1)} m³)`}
                        />
                      )}
                      {powerPart > 0 && (
                        <div
                          style={{ width: `${powerPct}%` }}
                          className="h-full bg-amber-500 transition-all"
                          title={`Electricity: ${formatKsh(powerPart)} (${formatNumber(bucket.powerKwh, 1)} kWh)`}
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

      {/* Meter Leaderboard & Category Insights */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Top Meters by Spend & Usage
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Ranked cumulative cost across recorded water and power meters
              </p>
            </div>
            <div className="inline-flex p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg">
              {(
                [
                  ['combined', 'All'],
                  ['water', 'Water'],
                  ['power', 'Power'],
                ] as [UtilityCategoryFilter, string][]
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setMeterListFilter(id)}
                  className={`px-2 py-1 text-[11px] font-medium rounded-md whitespace-nowrap cursor-pointer ${
                    meterListFilter === id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {meterLeaderboard.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No meter readings logged in this category yet.
            </p>
          ) : (
            <div className="space-y-2.5">
              {meterLeaderboard.slice(0, 12).map((m) => {
                const pct = (m.costKsh / maxMeterCost) * 100;
                return (
                  <div key={m.meterId} className="space-y-1">
                    <div className="flex items-center justify-between text-xs gap-2">
                      <span className="font-semibold text-slate-800 dark:text-slate-200 flex flex-wrap items-center gap-1.5 min-w-0">
                        <span className="truncate">{m.meterName}</span>
                        <span
                          className={`text-[10px] font-medium px-1.5 py-0.5 rounded shrink-0 ${
                            m.group === 'water'
                              ? 'bg-cyan-50 dark:bg-cyan-950/60 text-cyan-700 dark:text-cyan-300'
                              : 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300'
                          }`}
                        >
                          {m.categoryLabel}
                        </span>
                      </span>
                      <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100 shrink-0">
                        {formatKsh(m.costKsh)}
                        <span className="ml-2 text-[11px] font-normal text-slate-500">
                          ({formatNumber(m.volume, 1)} {m.unit})
                        </span>
                      </span>
                    </div>
                    <div className="h-2.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                      <div
                        style={{
                          width: `${m.costKsh > 0 ? Math.max(4, pct) : 0}%`,
                        }}
                        className={`h-full rounded-full ${m.group === 'water' ? 'bg-cyan-600' : 'bg-amber-500'}`}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Utility Category Breakdown
            </h3>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {categorySummary.map((item) => (
                <div
                  key={item.label}
                  className="py-2.5 flex items-center justify-between gap-2"
                >
                  <div>
                    <p className="font-medium text-slate-800 dark:text-slate-200">
                      {item.label}
                    </p>
                    <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                      {item.metric} · {item.count} entries
                    </p>
                  </div>
                  <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100 shrink-0">
                    {formatKsh(item.costKsh)}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              <span>Outlier & Spike Warnings ({anomalies.length})</span>
            </h3>
            {anomalies.length === 0 ? (
              <p className="text-xs text-emerald-700 dark:text-emerald-400">
                No unusual spikes detected across your recorded meters.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {anomalies.slice(0, 6).map((a) => (
                  <div
                    key={a.id}
                    className="py-2 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-slate-800 dark:text-slate-200 truncate">
                        {a.meterName}
                      </p>
                      <p className="text-[11px] text-slate-500 font-mono">
                        {a.date}
                      </p>
                    </div>
                    <span className="font-mono tabular-nums text-amber-700 dark:text-amber-400 font-semibold shrink-0">
                      +{a.percentageDiff}%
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
