import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  FileText,
  Printer,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  MeterDefinition,
  WaterBillingCycleType,
  WaterBillingInvoice,
  WaterDailyReading,
  WaterWeeklyReading,
} from '../types';
import {
  TTA_WATER_METER_ID,
  WATER_BILLING_RATE_KSH,
} from '../data/meterCatalog';
import { formatKsh, formatNumber } from '../utils/calculations';
import {
  TtaCycleFilter,
  buildWaterInvoice,
  formatInvoiceDate,
  generateEndOfMonthInvoices,
  getAllWaterMeters,
  getAvailableWaterBillingMonths,
  getMonthDateBounds,
  isBiMonthlyWaterMeter,
  resolveReadingsForPeriod,
  round2,
} from '../utils/waterBilling';
import {
  downloadBatchWaterInvoicesPdf,
  downloadSingleWaterInvoicePdf,
} from '../utils/invoicePdf';

interface WaterBillingSectionProps {
  meters?: MeterDefinition[];
  weeklyWater: WaterWeeklyReading[];
  dailyWater: WaterDailyReading[];
  onNotify?: (message: string) => void;
}

type BillingMode = 'eom' | 'custom';

interface ReadingOverride {
  opening: number;
  closing: number;
}

export const WaterBillingSection: React.FC<WaterBillingSectionProps> = ({
  meters,
  weeklyWater,
  dailyWater,
  onNotify,
}) => {
  const waterMeters = useMemo(() => {
    if (meters) {
      return meters.filter(
        (m) =>
          m.category === 'water_weekly' || m.category === 'water_daily_special'
      );
    }
    return getAllWaterMeters();
  }, [meters]);
  const availableMonths = useMemo(
    () => getAvailableWaterBillingMonths(weeklyWater, dailyWater),
    [weeklyWater, dailyWater]
  );

  // Default to latest month that has full or active billing data (prefer 2026-11 if present, else first)
  const defaultMonthKey = useMemo(() => {
    const nov = availableMonths.find((m) => m.key === '2026-11');
    return nov ? nov.key : availableMonths[0]?.key || '2026-11';
  }, [availableMonths]);

  const [mode, setMode] = useState<BillingMode>('eom');
  const [ratePerM3, setRatePerM3] = useState<number>(WATER_BILLING_RATE_KSH);

  // --- Mode 1: End-of-Month Automated Billing State ---
  const [eomMonthKey, setEomMonthKey] = useState<string>(defaultMonthKey);
  const [ttaFilter, setTtaFilter] = useState<TtaCycleFilter>('both');
  const [onlyActiveMeters, setOnlyActiveMeters] = useState<boolean>(false);
  const [eomOverrides, setEomOverrides] = useState<
    Record<string, ReadingOverride>
  >({});
  const [previewInvoice, setPreviewInvoice] =
    useState<WaterBillingInvoice | null>(null);

  const eomBounds = useMemo(
    () => getMonthDateBounds(eomMonthKey),
    [eomMonthKey]
  );

  const eomMonthIndex = availableMonths.findIndex((m) => m.key === eomMonthKey);
  const handlePrevEomMonth = () => {
    if (eomMonthIndex < availableMonths.length - 1) {
      setEomMonthKey(availableMonths[eomMonthIndex + 1].key);
    }
  };
  const handleNextEomMonth = () => {
    if (eomMonthIndex > 0) {
      setEomMonthKey(availableMonths[eomMonthIndex - 1].key);
    }
  };

  const baseEomInvoices = useMemo(
    () =>
      generateEndOfMonthInvoices(
        eomMonthKey,
        weeklyWater,
        dailyWater,
        ratePerM3,
        ttaFilter
      ),
    [eomMonthKey, weeklyWater, dailyWater, ratePerM3, ttaFilter, meters]
  );

  const eomInvoices = useMemo(() => {
    return baseEomInvoices.map((inv) => {
      const overrideKey = `${eomMonthKey}::${inv.meterId}::${inv.cycleType}`;
      const ov = eomOverrides[overrideKey];
      if (!ov) return inv;
      return buildWaterInvoice({
        meterId: inv.meterId,
        cycleType: inv.cycleType,
        cycleLabel: inv.cycleLabel,
        startDate: inv.startDate,
        endDate: inv.endDate,
        openingReading: ov.opening,
        closingReading: ov.closing,
        ratePerM3Ksh: ratePerM3,
        readingsCount: inv.readingsCount,
        loggedConsumptionM3: inv.loggedConsumptionM3,
        sourceNote: `${inv.sourceNote ? inv.sourceNote + ' · ' : ''}Adjusted manually in billing schedule`,
        lineItems: inv.lineItems,
        issueDate: inv.issueDate,
      });
    });
  }, [baseEomInvoices, eomOverrides, eomMonthKey, ratePerM3]);

  const displayedEomInvoices = useMemo(() => {
    if (!onlyActiveMeters) return eomInvoices;
    return eomInvoices.filter((inv) => inv.consumptionM3 > 0);
  }, [eomInvoices, onlyActiveMeters]);

  const eomTotals = useMemo(() => {
    const totalM3 = displayedEomInvoices.reduce(
      (acc, inv) => acc + inv.consumptionM3,
      0
    );
    const totalKsh = displayedEomInvoices.reduce(
      (acc, inv) => acc + inv.totalAmountKsh,
      0
    );
    const activeCount = displayedEomInvoices.filter(
      (inv) => inv.consumptionM3 > 0
    ).length;
    return {
      totalM3: round2(totalM3),
      totalKsh: round2(totalKsh),
      activeCount,
    };
  }, [displayedEomInvoices]);

  const hasEomOverrides = Object.keys(eomOverrides).some((k) =>
    k.startsWith(`${eomMonthKey}::`)
  );

  const handleUpdateEomReading = (
    inv: WaterBillingInvoice,
    field: 'opening' | 'closing',
    rawValue: string
  ) => {
    const parsed = parseFloat(rawValue);
    const num = Number.isNaN(parsed) ? 0 : Math.max(0, parsed);
    const key = `${eomMonthKey}::${inv.meterId}::${inv.cycleType}`;
    setEomOverrides((prev) => {
      const existing = prev[key] || {
        opening: inv.openingReading,
        closing: inv.closingReading,
      };
      return {
        ...prev,
        [key]: {
          ...existing,
          [field]: num,
        },
      };
    });
  };

  const handleDownloadSinglePdf = (invoice: WaterBillingInvoice) => {
    downloadSingleWaterInvoicePdf(invoice);
    onNotify?.(
      `Downloaded PDF invoice for ${invoice.meterName} (${formatKsh(invoice.totalAmountKsh)})`
    );
  };

  const handleDownloadAllEomPdf = () => {
    const targets =
      displayedEomInvoices.length > 0 ? displayedEomInvoices : eomInvoices;
    if (targets.length === 0) return;
    downloadBatchWaterInvoicesPdf(targets, eomBounds.monthLabel);
    onNotify?.(
      `Downloaded ${targets.length} End-of-Month invoices for ${eomBounds.monthLabel}`
    );
  };

  // --- Mode 2: Custom / Ad-Hoc Bill Calculator State ---
  const [customMeterId, setCustomMeterId] = useState<string>('wd-tta');
  const [customPresetMonth, setCustomPresetMonth] =
    useState<string>(defaultMonthKey);
  const [customCyclePreset, setCustomCyclePreset] =
    useState<WaterBillingCycleType>('bimonthly_first_half');
  const [customStartDate, setCustomStartDate] = useState<string>(() => {
    const b = getMonthDateBounds(defaultMonthKey);
    return b.firstHalfStart;
  });
  const [customEndDate, setCustomEndDate] = useState<string>(() => {
    const b = getMonthDateBounds(defaultMonthKey);
    return b.firstHalfEnd;
  });
  const [customStartReading, setCustomStartReading] = useState<string>('0');
  const [customEndReading, setCustomEndReading] = useState<string>('0');
  const [isCustomManualOverride, setIsCustomManualOverride] =
    useState<boolean>(false);

  // Sync preset cycle default when meter switches
  const handleSelectCustomMeter = (newMeterId: string) => {
    setCustomMeterId(newMeterId);
    setIsCustomManualOverride(false);
    const b = getMonthDateBounds(customPresetMonth);
    if (isBiMonthlyWaterMeter(newMeterId)) {
      setCustomCyclePreset('bimonthly_first_half');
      setCustomStartDate(b.firstHalfStart);
      setCustomEndDate(b.firstHalfEnd);
    } else {
      setCustomCyclePreset('monthly');
      setCustomStartDate(b.startDate);
      setCustomEndDate(b.endDate);
    }
  };

  const applyCyclePreset = (
    cycle: WaterBillingCycleType,
    monthKey: string = customPresetMonth
  ) => {
    setCustomCyclePreset(cycle);
    setCustomPresetMonth(monthKey);
    setIsCustomManualOverride(false);
    const b = getMonthDateBounds(monthKey);
    if (cycle === 'bimonthly_first_half') {
      setCustomStartDate(b.firstHalfStart);
      setCustomEndDate(b.firstHalfEnd);
    } else if (cycle === 'bimonthly_second_half') {
      setCustomStartDate(b.secondHalfStart);
      setCustomEndDate(b.secondHalfEnd);
    } else if (cycle === 'monthly') {
      setCustomStartDate(b.startDate);
      setCustomEndDate(b.endDate);
    }
  };

  const resolvedCustomPeriod = useMemo(
    () =>
      resolveReadingsForPeriod(
        customMeterId,
        customStartDate,
        customEndDate,
        weeklyWater,
        dailyWater
      ),
    [customMeterId, customStartDate, customEndDate, weeklyWater, dailyWater]
  );

  // Auto-populate Start/End readings when meter or dates change (unless user manually overrode)
  useEffect(() => {
    if (!isCustomManualOverride) {
      setCustomStartReading(String(resolvedCustomPeriod.openingReading));
      setCustomEndReading(String(resolvedCustomPeriod.closingReading));
    }
  }, [resolvedCustomPeriod, isCustomManualOverride]);

  const handleAutoFillCustomReadings = () => {
    setIsCustomManualOverride(false);
    setCustomStartReading(String(resolvedCustomPeriod.openingReading));
    setCustomEndReading(String(resolvedCustomPeriod.closingReading));
    onNotify?.('Auto-filled start and end readings from water meter logs');
  };

  const parsedStartReading = parseFloat(customStartReading);
  const parsedEndReading = parseFloat(customEndReading);
  const numericStart = Number.isNaN(parsedStartReading) ? 0 : parsedStartReading;
  const numericEnd = Number.isNaN(parsedEndReading) ? 0 : parsedEndReading;
  const isReadingInverted = numericEnd < numericStart;
  const isDateInverted =
    Boolean(customStartDate && customEndDate) && customEndDate < customStartDate;

  const customCycleLabel = useMemo(() => {
    if (customCyclePreset === 'bimonthly_first_half') {
      return 'Bi-Monthly (1st–15th)';
    }
    if (customCyclePreset === 'bimonthly_second_half') {
      return 'Bi-Monthly (16th–End of Month)';
    }
    if (customCyclePreset === 'monthly') {
      return `Full Month (${getMonthDateBounds(customStartDate.slice(0, 7)).monthLabel})`;
    }
    return 'Custom / Ad-Hoc Billing Period';
  }, [customCyclePreset, customStartDate]);

  const customInvoice = useMemo(
    () =>
      buildWaterInvoice({
        meterId: customMeterId,
        cycleType: customCyclePreset,
        cycleLabel: customCycleLabel,
        startDate: customStartDate,
        endDate: customEndDate,
        openingReading: numericStart,
        closingReading: numericEnd,
        ratePerM3Ksh: ratePerM3,
        readingsCount: resolvedCustomPeriod.readingsCount,
        loggedConsumptionM3: resolvedCustomPeriod.loggedConsumptionM3,
        sourceNote: isCustomManualOverride
          ? 'Custom start/end readings entered manually'
          : resolvedCustomPeriod.sourceNote,
        lineItems: resolvedCustomPeriod.lineItems,
      }),
    [
      customMeterId,
      customCyclePreset,
      customCycleLabel,
      customStartDate,
      customEndDate,
      numericStart,
      numericEnd,
      ratePerM3,
      resolvedCustomPeriod,
      isCustomManualOverride,
    ]
  );

  const selectedCustomMeter = waterMeters.find((m) => m.id === customMeterId);

  return (
    <div className="space-y-5">
      {/* Top Bar: Title & Mode Switcher */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Water Meter Billing &amp; Invoicing
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
            Standard Rate:{' '}
            <span className="font-mono font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
              {formatNumber(ratePerM3, 2)} KSH/m³
            </span>{' '}
            · Standard Meters: Full-Month Cycle · TTA Water Meter: Bi-Monthly
            (1st–15th &amp; 16th–End)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/80 p-0.5">
            <button
              type="button"
              onClick={() => setMode('eom')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap flex items-center gap-1.5 ${
                mode === 'eom'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Calendar className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Generate End-of-Month Invoices</span>
            </button>
            <button
              type="button"
              onClick={() => setMode('custom')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap flex items-center gap-1.5 ${
                mode === 'custom'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" />
              <span>Custom / Ad-Hoc Bill</span>
            </button>
          </div>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* WORKFLOW 1: AUTOMATED END-OF-MONTH BILLING & BATCH PDF EXPORT        */}
      {/* ===================================================================== */}
      {mode === 'eom' && (
        <div className="space-y-4">
          {/* Controls Toolbar */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3">
              {/* Month Navigator */}
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={handlePrevEomMonth}
                  disabled={eomMonthIndex >= availableMonths.length - 1}
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed"
                  title="Previous month"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <select
                  value={eomMonthKey}
                  onChange={(e) => setEomMonthKey(e.target.value)}
                  className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  {availableMonths.map((m) => (
                    <option key={m.key} value={m.key}>
                      {m.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleNextEomMonth}
                  disabled={eomMonthIndex <= 0}
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed"
                  title="Next month"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              {/* TTA Bi-Monthly Filter */}
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  TTA Cycle:
                </span>
                <select
                  value={ttaFilter}
                  onChange={(e) =>
                    setTtaFilter(e.target.value as TtaCycleFilter)
                  }
                  className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  <option value="both">Both Halves (1st–15th &amp; 16th–End)</option>
                  <option value="first_half">1st–15th Only</option>
                  <option value="second_half">16th–End Only</option>
                </select>
              </div>

              {/* Rate Control */}
              <div className="flex items-center gap-1.5">
                <label
                  htmlFor="eom-rate-input"
                  className="text-xs font-medium text-slate-500 dark:text-slate-400"
                >
                  Rate (KSH/m³):
                </label>
                <input
                  id="eom-rate-input"
                  type="number"
                  min={0}
                  step="1"
                  value={ratePerM3}
                  onChange={(e) => {
                    const v = parseFloat(e.target.value);
                    setRatePerM3(Number.isNaN(v) ? 0 : Math.max(0, v));
                  }}
                  className="w-20 px-2.5 py-1.5 text-xs font-mono font-semibold text-right rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
                {ratePerM3 !== WATER_BILLING_RATE_KSH && (
                  <button
                    type="button"
                    onClick={() => setRatePerM3(WATER_BILLING_RATE_KSH)}
                    className="text-[11px] font-semibold text-emerald-600 hover:text-emerald-700 dark:text-emerald-400 px-1.5"
                    title="Reset to standard 150 KSH/m³"
                  >
                    Reset 150
                  </button>
                )}
              </div>

              {/* Active Only Toggle */}
              <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={onlyActiveMeters}
                  onChange={(e) => setOnlyActiveMeters(e.target.checked)}
                  className="rounded border-slate-300 dark:border-slate-600 text-emerald-600 focus:ring-emerald-500"
                />
                <span>Hide 0 m³ meters</span>
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {hasEomOverrides && (
                <button
                  type="button"
                  onClick={() => {
                    setEomOverrides((prev) => {
                      const next: Record<string, ReadingOverride> = {};
                      Object.entries(prev).forEach(([k, v]) => {
                        if (!k.startsWith(`${eomMonthKey}::`)) next[k] = v;
                      });
                      return next;
                    });
                    onNotify?.('Reverted manual reading adjustments for this month');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg border border-slate-200 dark:border-slate-700 transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset Edits</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleDownloadAllEomPdf}
                disabled={displayedEomInvoices.length === 0}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 rounded-lg shadow-xs transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Generate &amp; Download All EOM PDF</span>
              </button>
            </div>
          </div>

          {/* Summary Strip (Single Elevation Divided Grid) */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
            <div className="p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Billing Month
              </div>
              <div className="mt-1 text-lg font-bold text-slate-900 dark:text-slate-100">
                {eomBounds.monthLabel}
              </div>
              <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {formatInvoiceDate(eomBounds.startDate)} –{' '}
                {formatInvoiceDate(eomBounds.endDate)}
              </div>
            </div>

            <div className="p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Total Consumption
              </div>
              <div className="mt-1 text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {formatNumber(eomTotals.totalM3, 2)} m³
              </div>
              <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {eomTotals.activeCount} active billing periods
              </div>
            </div>

            <div className="p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Standard Tariff Rate
              </div>
              <div className="mt-1 text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {formatNumber(ratePerM3, 2)} KSH/m³
              </div>
              <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Uniform water invoice rate
              </div>
            </div>

            <div className="p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Total EOM Billable
              </div>
              <div className="mt-1 text-lg font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                {formatKsh(eomTotals.totalKsh)}
              </div>
              <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {displayedEomInvoices.length} compiled invoice
                {displayedEomInvoices.length === 1 ? '' : 's'}
              </div>
            </div>
          </div>

          {/* High-Density End-of-Month Billing Schedule Table */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  End-of-Month Water Billing Schedule — {eomBounds.monthLabel}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Opening and closing readings auto-compiled from meter logs.
                  Edit any cell inline before exporting PDF.
                </p>
              </div>
              <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                {displayedEomInvoices.length} rows
              </span>
            </div>

            {displayedEomInvoices.length === 0 ? (
              <div className="py-12 px-4 text-center">
                <FileText className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
                <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                  No water meters with consumption &gt; 0 m³ in{' '}
                  {eomBounds.monthLabel}
                </p>
                <button
                  type="button"
                  onClick={() => setOnlyActiveMeters(false)}
                  className="mt-3 px-3 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 rounded-lg"
                >
                  Show All Meters
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/50 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 px-4">Meter &amp; Station</th>
                      <th className="py-2.5 px-3">Billing Cycle &amp; Dates</th>
                      <th className="py-2.5 px-3 text-right">Opening (m³)</th>
                      <th className="py-2.5 px-3 text-right">Closing (m³)</th>
                      <th className="py-2.5 px-3 text-right">
                        Consumption (m³)
                      </th>
                      <th className="py-2.5 px-3 text-right">Amount Due</th>
                      <th className="py-2.5 px-4 text-right">Invoice PDF</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                    {displayedEomInvoices.map((inv) => {
                      const isTta = inv.meterId === TTA_WATER_METER_ID;
                      const isZero = inv.consumptionM3 === 0;
                      return (
                        <tr
                          key={`${inv.meterId}-${inv.cycleType}`}
                          className="hover:bg-slate-50/80 dark:hover:bg-slate-800/30 transition-colors"
                        >
                          <td className="py-2.5 px-4 align-top">
                            <div className="font-semibold text-slate-900 dark:text-slate-100">
                              {inv.meterName}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              {inv.stationLocation}
                            </div>
                            {inv.sourceNote && (
                              <div className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5 max-w-xs">
                                {inv.sourceNote}
                              </div>
                            )}
                          </td>

                          <td className="py-2.5 px-3 align-top whitespace-nowrap">
                            <div
                              className={`font-semibold ${
                                isTta
                                  ? 'text-teal-700 dark:text-teal-400'
                                  : 'text-slate-700 dark:text-slate-300'
                              }`}
                            >
                              {inv.cycleType === 'monthly'
                                ? 'Full Month'
                                : inv.cycleType === 'bimonthly_first_half'
                                  ? 'Bi-Monthly (1st–15th)'
                                  : 'Bi-Monthly (16th–End)'}
                            </div>
                            <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                              {formatInvoiceDate(inv.startDate)} –{' '}
                              {formatInvoiceDate(inv.endDate)}
                            </div>
                          </td>

                          <td className="py-2.5 px-3 align-top text-right">
                            <input
                              type="number"
                              step="0.01"
                              min={0}
                              value={inv.openingReading}
                              onChange={(e) =>
                                handleUpdateEomReading(
                                  inv,
                                  'opening',
                                  e.target.value
                                )
                              }
                              aria-label={`${inv.meterName} opening reading`}
                              className="w-24 px-2 py-1 text-right font-mono text-xs tabular-nums rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                            />
                          </td>

                          <td className="py-2.5 px-3 align-top text-right">
                            <input
                              type="number"
                              step="0.01"
                              min={0}
                              value={inv.closingReading}
                              onChange={(e) =>
                                handleUpdateEomReading(
                                  inv,
                                  'closing',
                                  e.target.value
                                )
                              }
                              aria-label={`${inv.meterName} closing reading`}
                              className="w-24 px-2 py-1 text-right font-mono text-xs tabular-nums rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                            />
                          </td>

                          <td className="py-2.5 px-3 align-top text-right whitespace-nowrap">
                            <span
                              className={`font-mono font-bold tabular-nums ${
                                isZero
                                  ? 'text-slate-400 dark:text-slate-500'
                                  : 'text-slate-900 dark:text-slate-100'
                              }`}
                            >
                              {formatNumber(inv.consumptionM3, 2)} m³
                            </span>
                          </td>

                          <td className="py-2.5 px-3 align-top text-right whitespace-nowrap">
                            <span
                              className={`font-mono font-bold tabular-nums ${
                                isZero
                                  ? 'text-slate-400 dark:text-slate-500'
                                  : 'text-emerald-700 dark:text-emerald-400'
                              }`}
                            >
                              {formatKsh(inv.totalAmountKsh)}
                            </span>
                            <div className="text-[10px] font-mono text-slate-400 tabular-nums">
                              @ {formatNumber(inv.ratePerM3Ksh, 0)} KSH/m³
                            </div>
                          </td>

                          <td className="py-2.5 px-4 align-top text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setPreviewInvoice(inv)}
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded border border-slate-200 dark:border-slate-700 transition-colors"
                                title="Preview itemized invoice"
                              >
                                <Eye className="w-3 h-3" />
                                <span>Preview</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDownloadSinglePdf(inv)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-slate-900 hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-700 rounded transition-colors"
                                title="Generate and download PDF invoice"
                              >
                                <Download className="w-3 h-3" />
                                <span>PDF</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="border-t border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 font-bold text-xs">
                      <td
                        colSpan={4}
                        className="py-3 px-4 text-slate-700 dark:text-slate-200"
                      >
                        Total ({displayedEomInvoices.length} Water Billing
                        Periods · {eomBounds.monthLabel})
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                        {formatNumber(eomTotals.totalM3, 2)} m³
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                        {formatKsh(eomTotals.totalKsh)}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={handleDownloadAllEomPdf}
                          className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 hover:underline whitespace-nowrap"
                        >
                          Download Batch PDF
                        </button>
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* WORKFLOW 2: FLEXIBLE / AD-HOC BILL & INVOICE CALCULATOR               */}
      {/* ===================================================================== */}
      {mode === 'custom' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left: Flexible Meter, Date & Reading Selection */}
          <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Custom / Mid-Cycle Bill Builder
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Select meter, custom dates, and readings to calculate charge
                  at {formatNumber(ratePerM3, 0)} KSH/m³.
                </p>
              </div>
            </div>

            {/* Meter Selector */}
            <div>
              <label
                htmlFor="custom-meter-select"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Water Meter &amp; Station
              </label>
              <select
                id="custom-meter-select"
                value={customMeterId}
                onChange={(e) => handleSelectCustomMeter(e.target.value)}
                className="w-full px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                <optgroup label="Daily Special Water Meters">
                  {waterMeters
                    .filter((m) => m.category === 'water_daily_special')
                    .map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} (
                        {m.id === TTA_WATER_METER_ID
                          ? 'Bi-Monthly Default'
                          : 'Monthly Default'}
                        )
                      </option>
                    ))}
                </optgroup>
                <optgroup label="Weekly Water Meters (Monthly Default)">
                  {waterMeters
                    .filter((m) => m.category === 'water_weekly')
                    .map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                </optgroup>
              </select>
              {selectedCustomMeter && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  Station: {selectedCustomMeter.location} · Default Cycle:{' '}
                  <span className="font-semibold text-slate-700 dark:text-slate-300">
                    {isBiMonthlyWaterMeter(selectedCustomMeter.id)
                      ? 'Bi-Monthly (1st–15th & 16th–End)'
                      : 'Full Month'}
                  </span>
                </p>
              )}
            </div>

            {/* Quick Cycle Preset Fill */}
            <div className="pt-1">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Quick Billing Cycle Preset
                </span>
                <select
                  value={customPresetMonth}
                  onChange={(e) =>
                    applyCyclePreset(
                      customCyclePreset === 'custom'
                        ? isBiMonthlyWaterMeter(customMeterId)
                          ? 'bimonthly_first_half'
                          : 'monthly'
                        : customCyclePreset,
                      e.target.value
                    )
                  }
                  className="px-2 py-1 text-[11px] font-semibold rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
                >
                  {availableMonths.map((m) => (
                    <option key={m.key} value={m.key}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => applyCyclePreset('monthly')}
                  className={`px-2 py-1.5 text-[11px] font-semibold rounded-lg border transition-colors ${
                    customCyclePreset === 'monthly'
                      ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  Full Month
                </button>
                <button
                  type="button"
                  onClick={() => applyCyclePreset('bimonthly_first_half')}
                  className={`px-2 py-1.5 text-[11px] font-semibold rounded-lg border transition-colors ${
                    customCyclePreset === 'bimonthly_first_half'
                      ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  1st–15th Half
                </button>
                <button
                  type="button"
                  onClick={() => applyCyclePreset('bimonthly_second_half')}
                  className={`px-2 py-1.5 text-[11px] font-semibold rounded-lg border transition-colors ${
                    customCyclePreset === 'bimonthly_second_half'
                      ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  16th–End Half
                </button>
              </div>
            </div>

            {/* Custom Start Date & End Date */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="custom-start-date"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  Start Date
                </label>
                <input
                  id="custom-start-date"
                  type="date"
                  value={customStartDate}
                  onChange={(e) => {
                    setCustomStartDate(e.target.value);
                    setCustomCyclePreset('custom');
                    setIsCustomManualOverride(false);
                  }}
                  className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
              <div>
                <label
                  htmlFor="custom-end-date"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  End Date
                </label>
                <input
                  id="custom-end-date"
                  type="date"
                  value={customEndDate}
                  onChange={(e) => {
                    setCustomEndDate(e.target.value);
                    setCustomCyclePreset('custom');
                    setIsCustomManualOverride(false);
                  }}
                  className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            </div>

            {isDateInverted && (
              <div className="text-xs text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 rounded-lg px-3 py-2">
                End Date is earlier than Start Date. Adjust the billing window.
              </div>
            )}

            {/* Start Reading & End Reading (Editable + Auto-Fill) */}
            <div className="pt-1 border-t border-slate-100 dark:border-slate-800 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Meter Readings (m³)
                </span>
                <button
                  type="button"
                  onClick={handleAutoFillCustomReadings}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Auto-Fill from Tracker</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="custom-start-reading"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                  >
                    Start / Opening Reading (m³)
                  </label>
                  <input
                    id="custom-start-reading"
                    type="number"
                    step="0.01"
                    min={0}
                    value={customStartReading}
                    onChange={(e) => {
                      setIsCustomManualOverride(true);
                      setCustomStartReading(e.target.value);
                    }}
                    className="w-full px-3 py-2 text-sm font-mono font-semibold tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <label
                    htmlFor="custom-end-reading"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                  >
                    End / Closing Reading (m³)
                  </label>
                  <input
                    id="custom-end-reading"
                    type="number"
                    step="0.01"
                    min={0}
                    value={customEndReading}
                    onChange={(e) => {
                      setIsCustomManualOverride(true);
                      setCustomEndReading(e.target.value);
                    }}
                    className="w-full px-3 py-2 text-sm font-mono font-semibold tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>

              {isReadingInverted && (
                <div className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 rounded-lg px-3 py-2">
                  Closing Reading ({formatNumber(numericEnd, 2)}) is lower than
                  Opening Reading ({formatNumber(numericStart, 2)}). Net
                  consumption is clamped to 0.00 m³.
                </div>
              )}

              {/* Unit Rate Field */}
              <div className="flex items-center justify-between gap-3 pt-1">
                <label
                  htmlFor="custom-rate-input"
                  className="text-xs font-medium text-slate-600 dark:text-slate-400"
                >
                  Unit Tariff Rate (KSH / m³)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="custom-rate-input"
                    type="number"
                    step="1"
                    min={0}
                    value={ratePerM3}
                    onChange={(e) => {
                      const v = parseFloat(e.target.value);
                      setRatePerM3(Number.isNaN(v) ? 0 : Math.max(0, v));
                    }}
                    className="w-24 px-2.5 py-1.5 text-xs font-mono font-semibold text-right tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                  {ratePerM3 !== WATER_BILLING_RATE_KSH && (
                    <button
                      type="button"
                      onClick={() => setRatePerM3(WATER_BILLING_RATE_KSH)}
                      className="text-[11px] font-semibold text-emerald-600 hover:underline"
                    >
                      150
                    </button>
                  )}
                </div>
              </div>

              {/* Calculation Formula Summary */}
              <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 rounded-lg p-3 text-xs space-y-1">
                <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                  <span>Consumption (End − Start):</span>
                  <span className="font-mono font-bold tabular-nums text-slate-900 dark:text-slate-100">
                    {formatNumber(customInvoice.consumptionM3, 2)} m³
                  </span>
                </div>
                <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                  <span>
                    Charge ({formatNumber(customInvoice.consumptionM3, 2)} ×{' '}
                    {formatNumber(ratePerM3, 2)} KSH):
                  </span>
                  <span className="font-mono font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                    {formatKsh(customInvoice.totalAmountKsh)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Right: Live Itemized Invoice Preview & One-Click PDF Download */}
          <div className="lg:col-span-7">
            <InvoiceDocumentCard
              invoice={customInvoice}
              onDownloadPdf={() => handleDownloadSinglePdf(customInvoice)}
            />
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL: ITEMIZED INVOICE PREVIEW FROM EOM ROW                          */}
      {/* ===================================================================== */}
      {previewInvoice && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label={`Invoice preview for ${previewInvoice.meterName}`}
        >
          <div className="w-full max-w-3xl my-auto">
            <div className="flex items-center justify-end mb-2">
              <button
                type="button"
                onClick={() => setPreviewInvoice(null)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg border border-slate-700"
              >
                <X className="w-3.5 h-3.5" />
                <span>Close Preview</span>
              </button>
            </div>
            <InvoiceDocumentCard
              invoice={previewInvoice}
              onDownloadPdf={() => handleDownloadSinglePdf(previewInvoice)}
            />
          </div>
        </div>
      )}
    </div>
  );
};

interface InvoiceDocumentCardProps {
  invoice: WaterBillingInvoice;
  onDownloadPdf: () => void;
}

const InvoiceDocumentCard: React.FC<InvoiceDocumentCardProps> = ({
  invoice,
  onDownloadPdf,
}) => {
  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-xs">
      {/* Invoice Banner */}
      <div className="bg-slate-900 text-white px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b-2 border-emerald-500">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
            Gathoni Park Farm · Water Billing Invoice
          </div>
          <div className="text-base sm:text-lg font-bold tracking-tight mt-0.5">
            {invoice.meterName}
          </div>
          <div className="text-xs text-slate-300 mt-0.5">
            Station: {invoice.stationLocation}
          </div>
        </div>

        <div className="sm:text-right shrink-0">
          <div className="text-xs font-mono text-slate-300">
            {invoice.invoiceNumber}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            Issued {formatInvoiceDate(invoice.issueDate)}
          </div>
          <button
            type="button"
            onClick={onDownloadPdf}
            className="mt-2.5 inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-slate-900 bg-emerald-400 hover:bg-emerald-300 rounded-lg transition-colors whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Generate &amp; Download PDF</span>
          </button>
        </div>
      </div>

      {/* Invoice Body */}
      <div className="p-5 space-y-5">
        {/* Metadata Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pb-4 border-b border-slate-200 dark:border-slate-800 text-xs">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Billing Period
            </div>
            <div className="mt-1 font-semibold text-slate-900 dark:text-slate-100 font-mono tabular-nums">
              {formatInvoiceDate(invoice.startDate)} –{' '}
              {formatInvoiceDate(invoice.endDate)}
            </div>
            <div className="text-[11px] text-emerald-700 dark:text-emerald-400 mt-0.5 font-medium">
              {invoice.cycleLabel}
            </div>
          </div>

          <div className="sm:text-right">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Meter Readings &amp; Tariff
            </div>
            <div className="mt-1 font-mono tabular-nums text-slate-800 dark:text-slate-200">
              Opening:{' '}
              <span className="font-bold">
                {formatNumber(invoice.openingReading, 2)} m³
              </span>{' '}
              · Closing:{' '}
              <span className="font-bold">
                {formatNumber(invoice.closingReading, 2)} m³
              </span>
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
              Unit Rate: {formatNumber(invoice.ratePerM3Ksh, 2)} KSH / m³
            </div>
          </div>
        </div>

        {/* Itemized Charge Table */}
        <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <th className="py-2.5 px-3">Meter / Line Item</th>
                <th className="py-2.5 px-3 text-right">Opening (m³)</th>
                <th className="py-2.5 px-3 text-right">Closing (m³)</th>
                <th className="py-2.5 px-3 text-right">Consumption (m³)</th>
                <th className="py-2.5 px-3 text-right">Rate (KSH/m³)</th>
                <th className="py-2.5 px-3 text-right">Total (KSH)</th>
              </tr>
            </thead>
            <tbody>
              <tr className="text-slate-800 dark:text-slate-200">
                <td className="py-3 px-3">
                  <div className="font-semibold text-slate-900 dark:text-slate-100">
                    {invoice.meterName}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {invoice.stationLocation}
                  </div>
                </td>
                <td className="py-3 px-3 text-right font-mono tabular-nums">
                  {formatNumber(invoice.openingReading, 2)}
                </td>
                <td className="py-3 px-3 text-right font-mono tabular-nums">
                  {formatNumber(invoice.closingReading, 2)}
                </td>
                <td className="py-3 px-3 text-right font-mono font-bold tabular-nums text-slate-900 dark:text-slate-100">
                  {formatNumber(invoice.consumptionM3, 2)}
                </td>
                <td className="py-3 px-3 text-right font-mono tabular-nums">
                  {formatNumber(invoice.ratePerM3Ksh, 2)}
                </td>
                <td className="py-3 px-3 text-right font-mono font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                  {formatKsh(invoice.totalAmountKsh)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Amount Due Footer */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2">
          <div className="text-xs text-slate-500 dark:text-slate-400 space-y-0.5">
            {invoice.sourceNote && <div>Source: {invoice.sourceNote}</div>}
            <div>
              Formula: ({formatNumber(invoice.closingReading, 2)} −{' '}
              {formatNumber(invoice.openingReading, 2)}) m³ ×{' '}
              {formatNumber(invoice.ratePerM3Ksh, 2)} KSH/m³
            </div>
          </div>

          <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/80 rounded-lg px-4 py-3 text-right shrink-0">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
              Total Amount Due
            </div>
            <div className="text-xl font-bold font-mono tabular-nums text-emerald-800 dark:text-emerald-300 mt-0.5">
              {formatKsh(invoice.totalAmountKsh)}
            </div>
          </div>
        </div>

        {/* Optional Matched Period Reading Breakdown */}
        {invoice.lineItems && invoice.lineItems.length > 0 && (
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
              Matched Tracker Readings ({invoice.lineItems.length} entr
              {invoice.lineItems.length === 1 ? 'y' : 'ies'})
            </div>
            <div className="max-h-44 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-lg">
              <table className="w-full text-left border-collapse text-[11px]">
                <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="py-1.5 px-3 font-semibold">Date / Period</th>
                    <th className="py-1.5 px-3 font-semibold text-right">
                      Start (m³)
                    </th>
                    <th className="py-1.5 px-3 font-semibold text-right">
                      End (m³)
                    </th>
                    <th className="py-1.5 px-3 font-semibold text-right">
                      Logged (m³)
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 font-mono tabular-nums text-slate-600 dark:text-slate-300">
                  {invoice.lineItems.map((item) => (
                    <tr key={`${item.date}-${item.label}`}>
                      <td className="py-1.5 px-3 font-sans">{item.label}</td>
                      <td className="py-1.5 px-3 text-right">
                        {formatNumber(item.startReading, 2)}
                      </td>
                      <td className="py-1.5 px-3 text-right">
                        {formatNumber(item.endReading, 2)}
                      </td>
                      <td className="py-1.5 px-3 text-right font-semibold text-slate-800 dark:text-slate-200">
                        {formatNumber(item.consumption, 2)}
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
