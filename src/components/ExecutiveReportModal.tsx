import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  Download,
  FileText,
  AlertTriangle,
  CheckCircle2,
  Droplet,
  Zap,
  TrendingUp,
  Building2,
  ClipboardList,
  ShieldAlert,
  Lightbulb,
  Loader2,
} from 'lucide-react';
import {
  MeterDefinition,
  WaterWeeklyReading,
  WaterDailyReading,
  ElectricityPostpaidReading,
  ElectricityPrepaidToken,
} from '../types';
import {
  buildExecutiveReportData,
  renderExecutiveCharts,
  ExecutiveChartsBundle,
} from '../utils/executiveReportData';
import { generateAndDownloadExecutivePdf } from '../utils/executiveReportPdf';
import { formatKsh, formatNumber } from '../utils/calculations';

interface ExecutiveReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  meters: MeterDefinition[];
  weeklyWater: WaterWeeklyReading[];
  dailyWater: WaterDailyReading[];
  postpaidPower: ElectricityPostpaidReading[];
  prepaidTokens: ElectricityPrepaidToken[];
  onNotify: (msg: string) => void;
}

type PreviewFilter = 'all' | 'charts' | 'redflags' | 'ledger';

export const ExecutiveReportModal: React.FC<ExecutiveReportModalProps> = ({
  isOpen,
  onClose,
  meters,
  weeklyWater,
  dailyWater,
  postpaidPower,
  prepaidTokens,
  onNotify,
}) => {
  const [viewMode, setViewMode] = useState<PreviewFilter>('all');
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);

  const reportData = useMemo(() => {
    if (!isOpen) return null;
    return buildExecutiveReportData(
      meters,
      weeklyWater,
      dailyWater,
      postpaidPower,
      prepaidTokens
    );
  }, [isOpen, meters, weeklyWater, dailyWater, postpaidPower, prepaidTokens]);

  const charts: ExecutiveChartsBundle | null = useMemo(() => {
    if (!reportData) return null;
    return renderExecutiveCharts(reportData);
  }, [reportData]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !reportData || !charts) return null;

  const handleDownloadPdf = async () => {
    try {
      setIsGeneratingPdf(true);
      await generateAndDownloadExecutivePdf(reportData, charts);
      onNotify(
        `Executive Utility Report PDF downloaded (${reportData.activeMeters.length} meters)`
      );
    } catch (err) {
      console.error('Failed to generate executive PDF:', err);
      onNotify('Failed to generate PDF report. Please try again.');
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-labelledby="executive-report-modal-title"
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl w-full max-w-6xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Sticky Modal Top Action Bar */}
        <div className="px-4 sm:px-6 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-900 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-emerald-400 text-[11px] font-bold uppercase tracking-wider">
              <FileText className="w-3.5 h-3.5 shrink-0" />
              <span>Gathoni Park Farm · Executive Report Preview</span>
            </div>
            <h2
              id="executive-report-modal-title"
              className="text-base sm:text-lg font-bold text-white truncate mt-0.5"
            >
              Utility &amp; Service Charge Intelligence Report
            </h2>
            <p className="text-[11px] text-slate-300 font-mono tabular-nums mt-0.5">
              Period: {reportData.periodLabel} · Fleet: {reportData.activeMeters.length}/{reportData.activeMeters.length} Active · Generated {reportData.generatedAtLabel}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={handleDownloadPdf}
              disabled={isGeneratingPdf}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-slate-950 bg-emerald-400 hover:bg-emerald-300 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isGeneratingPdf ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              <span>{isGeneratingPdf ? 'Building PDF...' : 'Download Executive PDF'}</span>
            </button>
            <button
              onClick={onClose}
              className="p-2 text-slate-300 hover:text-white hover:bg-slate-800 rounded-lg transition-colors shrink-0 cursor-pointer"
              aria-label="Close Report Preview"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Section Filter Strip */}
        <div className="px-4 sm:px-6 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: 'Full Executive Preview' },
                { id: 'charts', label: 'Pictorial Charts (3)' },
                {
                  id: 'redflags',
                  label: `Red Flags & Actions (${reportData.redFlags.length})`,
                },
                {
                  id: 'ledger',
                  label: `All Meters Ledger (${reportData.activeMeters.length})`,
                },
              ] as { id: PreviewFilter; label: string }[]
            ).map((tab) => (
              <button
                key={tab.id}
                onClick={() => setViewMode(tab.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  viewMode === tab.id
                    ? 'bg-slate-900 text-white dark:bg-emerald-500 dark:text-slate-950'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {reportData.totalRecordsCount} recorded ledger entries included in PDF
          </div>
        </div>

        {/* Scrollable Report Preview Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6 bg-white dark:bg-slate-900">
          {/* 1. Executive KPI Summary */}
          {(viewMode === 'all' || viewMode === 'charts') && (
            <section className="space-y-3">
              <div className="flex items-baseline justify-between border-b border-slate-200 dark:border-slate-800 pb-2">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wide">
                  1. Executive Summary &amp; KPI Overview
                </h3>
                <span className="text-[11px] font-mono text-slate-500">
                  {reportData.periodLabel}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40">
                  <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <span>Total Water Recorded</span>
                    <Droplet className="w-3.5 h-3.5 text-cyan-600" />
                  </div>
                  <div className="mt-1.5 text-xl font-mono font-extrabold tabular-nums text-slate-900 dark:text-slate-100">
                    {formatNumber(reportData.totals.totalWaterM3, 1)} m³
                  </div>
                  <div className="mt-1 text-[11px] text-slate-500 font-mono tabular-nums">
                    Weekly {formatNumber(reportData.totals.totalWaterWeeklyM3, 0)} · Daily {formatNumber(reportData.totals.totalWaterDailyM3, 0)}
                  </div>
                  <div className="mt-1.5 pt-1.5 border-t border-slate-200/80 dark:border-slate-800 text-[11px] font-mono font-semibold text-cyan-700 dark:text-cyan-400">
                    Est. {formatKsh(reportData.totals.estimatedWaterCostKsh)}
                  </div>
                </div>

                <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40">
                  <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <span>Total Power Consumed</span>
                    <Zap className="w-3.5 h-3.5 text-amber-600" />
                  </div>
                  <div className="mt-1.5 text-xl font-mono font-extrabold tabular-nums text-slate-900 dark:text-slate-100">
                    {formatNumber(reportData.totals.totalElectricityKwh, 1)} kWh
                  </div>
                  <div className="mt-1 text-[11px] text-slate-500 font-mono tabular-nums">
                    Postpaid {formatNumber(reportData.totals.totalPostpaidKwh, 0)} · Prepaid {formatNumber(reportData.totals.totalPrepaidUnitsKwh, 0)}
                  </div>
                  <div className="mt-1.5 pt-1.5 border-t border-slate-200/80 dark:border-slate-800 text-[11px] font-mono font-semibold text-amber-700 dark:text-amber-400">
                    Blended: KSh {formatNumber(reportData.totals.effectiveElectCostPerKwh, 2)}/kWh
                  </div>
                </div>

                <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40">
                  <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <span>Total Utility Spend</span>
                    <TrendingUp className="w-3.5 h-3.5 text-emerald-600" />
                  </div>
                  <div className="mt-1.5 text-xl font-mono font-extrabold tabular-nums text-slate-900 dark:text-slate-100">
                    {formatKsh(reportData.totals.combinedTotalCostKsh)}
                  </div>
                  <div className="mt-1 text-[11px] text-slate-500 font-mono tabular-nums">
                    Power {formatKsh(reportData.totals.totalElectricityCostKsh)}
                  </div>
                  <div className="mt-1.5 pt-1.5 border-t border-slate-200/80 dark:border-slate-800 text-[11px] font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                    @ KSh 150 Water Bill: {formatKsh(reportData.totals.waterBillableValueKsh)}
                  </div>
                </div>

                <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40">
                  <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <span>Active Meter Fleet</span>
                    <Building2 className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300" />
                  </div>
                  <div className="mt-1.5 text-xl font-mono font-extrabold tabular-nums text-slate-900 dark:text-slate-100">
                    {reportData.activeMeters.length} / {reportData.activeMeters.length} Active
                  </div>
                  <div className="mt-1 text-[11px] text-slate-500 font-mono tabular-nums">
                    {reportData.waterMetersCount} Water · {reportData.powerMetersCount} Power
                  </div>
                  <div className="mt-1.5 pt-1.5 border-t border-slate-200/80 dark:border-slate-800 text-[11px] font-mono font-semibold text-slate-700 dark:text-slate-300">
                    Monday Compliance: {reportData.mondayLoggedCount}/{reportData.mondayRequiredCount}
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* 2. Pictorial Charts Preview */}
          {(viewMode === 'all' || viewMode === 'charts') && (
            <section className="space-y-4">
              <div className="flex items-baseline justify-between border-b border-slate-200 dark:border-slate-800 pb-2">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wide">
                  2. Pictorial Data Representations (Embedded into PDF)
                </h3>
                <span className="text-[11px] text-slate-500">
                  High-DPI Donut, All-Meter Bar &amp; WoW Trend Charts
                </span>
              </div>

              <div className="space-y-4">
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden bg-white p-2">
                  <img
                    src={charts.spendShareChartUrl}
                    alt="Utility Spend and Category Allocation Donut Chart"
                    className="w-full h-auto rounded-md"
                  />
                </div>
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden bg-white p-2">
                  <img
                    src={charts.weeklyTrendChartUrl}
                    alt="Week-over-Week Water Consumption and Spend Trend Line Chart"
                    className="w-full h-auto rounded-md"
                  />
                </div>
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden bg-white p-2">
                  <img
                    src={charts.meterComparisonChartUrl}
                    alt="All Active Meters Consumption and Spend Comparison Bar Chart"
                    className="w-full h-auto rounded-md"
                  />
                </div>
              </div>
            </section>
          )}

          {/* 3. Flier Callouts & Operational Notes */}
          {viewMode === 'all' && (
            <section className="space-y-4">
              <div className="flex items-baseline justify-between border-b border-slate-200 dark:border-slate-800 pb-2">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wide flex items-center gap-1.5">
                  <ClipboardList className="w-4 h-4 text-emerald-600" />
                  <span>3. Flier Notices &amp; Operational Notes</span>
                </h3>
                <span className="text-[11px] text-slate-500">
                  Compliance, Billing Directives &amp; Tariff Benchmarks
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {reportData.fliers.map((flier) => {
                  const toneClasses =
                    flier.tone === 'amber'
                      ? 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/70'
                      : flier.tone === 'cyan'
                      ? 'bg-cyan-50/70 dark:bg-cyan-950/30 border-cyan-200 dark:border-cyan-800/70'
                      : 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/70';

                  const badgeClasses =
                    flier.tone === 'amber'
                      ? 'text-amber-800 dark:text-amber-300'
                      : flier.tone === 'cyan'
                      ? 'text-cyan-800 dark:text-cyan-300'
                      : 'text-emerald-800 dark:text-emerald-300';

                  return (
                    <div
                      key={flier.id}
                      className={`p-4 rounded-lg border ${toneClasses} flex flex-col justify-between gap-2`}
                    >
                      <div>
                        <div className={`text-[10px] font-bold uppercase tracking-wider ${badgeClasses}`}>
                          {flier.badge}
                        </div>
                        <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100 mt-1">
                          {flier.title}
                        </h4>
                        <p className="text-xs text-slate-600 dark:text-slate-300 mt-1.5 leading-relaxed">
                          {flier.body}
                        </p>
                      </div>
                      <div className={`pt-2 border-t border-slate-200/70 dark:border-slate-700/60 text-[11px] font-semibold ${badgeClasses}`}>
                        {flier.highlights.join(' · ')}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Tariff & Operational Notes Grid */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
                  <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-800 dark:text-slate-200">
                    Tariff &amp; Billing Assumptions
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {reportData.tariffAssumptions.map((t) => (
                      <div
                        key={t.label}
                        className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
                      >
                        <div>
                          <div className="font-semibold text-slate-800 dark:text-slate-200">
                            {t.label}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {t.detail}
                          </div>
                        </div>
                        <span className="font-mono font-bold tabular-nums text-emerald-700 dark:text-emerald-400 shrink-0">
                          {t.value}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
                  <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-800 dark:text-slate-200">
                    Recorded Meter &amp; Operational Field Notes ({reportData.operationalNotes.length})
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-60 overflow-y-auto">
                    {reportData.operationalNotes.map((n, idx) => (
                      <div key={idx} className="px-4 py-2 text-xs">
                        <div className="flex items-center justify-between text-[11px] text-slate-500">
                          <span className="font-semibold text-slate-800 dark:text-slate-200">
                            {n.source}
                          </span>
                          <span className="font-mono">{n.date}</span>
                        </div>
                        <p className="text-slate-600 dark:text-slate-300 mt-0.5">
                          {n.note}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* 4 & 5. Red Flags & Recommendations */}
          {(viewMode === 'all' || viewMode === 'redflags') && (
            <section className="space-y-5">
              {/* Red Flags */}
              <div className="space-y-3">
                <div className="flex items-baseline justify-between border-b border-slate-200 dark:border-slate-800 pb-2">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wide flex items-center gap-1.5">
                    <ShieldAlert className="w-4 h-4 text-red-600" />
                    <span>4. Red Flags &amp; Anomaly Detection ({reportData.redFlags.length})</span>
                  </h3>
                  <span className="text-[11px] font-mono text-slate-500">
                    Spikes · Negative/Reset Rows · Pending Monday Logs
                  </span>
                </div>

                {reportData.redFlags.length === 0 ? (
                  <div className="p-4 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 flex items-center gap-2 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>No statistical spikes, negative entries, or pending Monday gaps detected.</span>
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 font-semibold">
                          <th className="py-2.5 px-3">Severity</th>
                          <th className="py-2.5 px-3">Meter &amp; Category</th>
                          <th className="py-2.5 px-3">Date</th>
                          <th className="py-2.5 px-3 text-right">Observed</th>
                          <th className="py-2.5 px-3 text-right">Baseline</th>
                          <th className="py-2.5 px-3 text-right">Deviation</th>
                          <th className="py-2.5 px-3">Diagnostic Summary</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {reportData.redFlags.map((rf) => (
                          <tr
                            key={rf.id}
                            className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40"
                          >
                            <td className="py-2.5 px-3 align-top">
                              <span
                                className={`inline-block px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider ${
                                  rf.severity === 'high'
                                    ? 'bg-red-100 text-red-800 dark:bg-red-950/70 dark:text-red-300'
                                    : rf.severity === 'medium'
                                    ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
                                    : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                                }`}
                              >
                                {rf.severity}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 align-top">
                              <div className="font-bold text-slate-900 dark:text-slate-100">
                                {rf.meterName}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                {rf.categoryLabel}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 align-top font-mono tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                              {rf.date}
                            </td>
                            <td className="py-2.5 px-3 align-top text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                              {rf.observedLabel}
                            </td>
                            <td className="py-2.5 px-3 align-top text-right font-mono tabular-nums text-slate-500 whitespace-nowrap">
                              {rf.baselineLabel}
                            </td>
                            <td className="py-2.5 px-3 align-top text-right font-mono tabular-nums font-bold text-red-700 dark:text-red-400 whitespace-nowrap">
                              {rf.deviationLabel}
                            </td>
                            <td className="py-2.5 px-3 align-top text-slate-600 dark:text-slate-300">
                              {rf.summary}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Actionable Recommendations */}
              <div className="space-y-3">
                <div className="flex items-baseline justify-between border-b border-slate-200 dark:border-slate-800 pb-2">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wide flex items-center gap-1.5">
                    <Lightbulb className="w-4 h-4 text-emerald-600" />
                    <span>5. Actionable Recommendations</span>
                  </h3>
                  <span className="text-[11px] text-slate-500">
                    Prioritized corrective controls
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {reportData.recommendations.map((rec) => (
                    <div
                      key={rec.id}
                      className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/30 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                          {rec.area}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                            rec.priority === 'High'
                              ? 'bg-red-100 text-red-800 dark:bg-red-950/70 dark:text-red-300'
                              : rec.priority === 'Medium'
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
                              : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
                          }`}
                        >
                          {rec.priority} Priority
                        </span>
                      </div>
                      <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100">
                        {rec.title}
                      </h4>
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        {rec.action}
                      </p>
                      <div className="pt-1 text-[11px] text-slate-500 dark:text-slate-400">
                        <span className="font-semibold">Scope:</span> {rec.targetMeters}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          )}

          {/* 6. All Active Meters Fleet Ledger Summary */}
          {(viewMode === 'all' || viewMode === 'ledger') && (
            <section className="space-y-3">
              <div className="flex items-baseline justify-between border-b border-slate-200 dark:border-slate-800 pb-2">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wide">
                  6. Active Meter Fleet Ledger Summary ({reportData.meterSummaries.length} Meters)
                </h3>
                <span className="text-[11px] text-slate-500">
                  Full itemized cycle tables included in downloaded PDF appendix
                </span>
              </div>

              <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 font-semibold">
                      <th className="py-2.5 px-3">Meter Name</th>
                      <th className="py-2.5 px-3">Category</th>
                      <th className="py-2.5 px-3">Schedule</th>
                      <th className="py-2.5 px-3 text-center">Logs</th>
                      <th className="py-2.5 px-3 text-right">Total Usage</th>
                      <th className="py-2.5 px-3">Latest Date</th>
                      <th className="py-2.5 px-3 text-right">Latest Value</th>
                      <th className="py-2.5 px-3 text-right">Est. Value (KSh)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {reportData.meterSummaries.map((m) => (
                      <tr
                        key={m.meterId}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                      >
                        <td className="py-2 px-3 font-bold text-slate-900 dark:text-slate-100">
                          {m.meterName}
                        </td>
                        <td className="py-2 px-3 text-slate-600 dark:text-slate-300">
                          {m.categoryLabel}
                        </td>
                        <td className="py-2 px-3 text-slate-500">{m.schedule}</td>
                        <td className="py-2 px-3 text-center font-mono tabular-nums">
                          {m.recordsCount}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                          {formatNumber(m.totalUsage, 1)} {m.unit}
                        </td>
                        <td className="py-2 px-3 font-mono tabular-nums text-slate-500">
                          {m.latestDate}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {m.latestReadingValue}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400">
                          {formatKsh(m.estimatedValueKsh)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>

        {/* Sticky Bottom Footer */}
        <div className="px-4 sm:px-6 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
            <span>
              Multi-page PDF exports all {reportData.activeMeters.length} meters, 3 embedded charts, {reportData.redFlags.length} red flags, recommendations, and complete ledger appendices.
            </span>
          </div>
          <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
            <button
              onClick={onClose}
              className="px-3.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg transition-colors cursor-pointer"
            >
              Close
            </button>
            <button
              onClick={handleDownloadPdf}
              disabled={isGeneratingPdf}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              {isGeneratingPdf ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>Download Full PDF</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
