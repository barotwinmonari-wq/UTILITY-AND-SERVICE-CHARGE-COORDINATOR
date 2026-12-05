import {
  MeterDefinition,
  MeterCategory,
  WaterWeeklyReading,
  WaterDailyReading,
  ElectricityPostpaidReading,
  ElectricityPrepaidToken,
} from '../types';
import {
  DEFAULT_WATER_RATE_PER_M3,
  WATER_BILLING_RATE_KSH,
  DEFAULT_POSTPAID_TARIFF_KSH,
} from '../data/meterCatalog';
import {
  computeUtilityTotals,
  computeWeeklyTrends,
  detectAnomalies,
} from './calculations';

export type RedFlagSeverity = 'high' | 'medium' | 'low';

export interface ExecutiveRedFlag {
  id: string;
  severity: RedFlagSeverity;
  categoryLabel: string;
  meterId: string;
  meterName: string;
  date: string;
  observedLabel: string;
  baselineLabel: string;
  deviationLabel: string;
  summary: string;
}

export interface ExecutiveRecommendation {
  id: string;
  priority: 'High' | 'Medium' | 'Standard';
  area: string;
  title: string;
  action: string;
  targetMeters: string;
}

export interface ExecutiveFlierNotice {
  id: string;
  tone: 'amber' | 'cyan' | 'emerald';
  badge: string;
  title: string;
  body: string;
  highlights: string[];
}

export interface MeterLedgerSummaryRow {
  meterId: string;
  meterName: string;
  meterNumber: string;
  category: MeterCategory;
  categoryLabel: string;
  location: string;
  schedule: string;
  unit: string;
  recordsCount: number;
  totalUsage: number;
  latestDate: string;
  latestReadingValue: string;
  estimatedValueKsh: number;
  status: 'Active' | 'No Logs';
}

export interface ExecutiveOperationalNote {
  source: string;
  date: string;
  note: string;
}

export interface ExecutiveChartsBundle {
  spendShareChartUrl: string;
  meterComparisonChartUrl: string;
  weeklyTrendChartUrl: string;
}

export interface ExecutiveReportData {
  generatedAtIso: string;
  generatedAtLabel: string;
  periodStart: string;
  periodEnd: string;
  periodLabel: string;
  activeMeters: MeterDefinition[];
  waterMetersCount: number;
  powerMetersCount: number;
  totalRecordsCount: number;
  totals: ReturnType<typeof computeUtilityTotals> & {
    waterBillableValueKsh: number;
  };
  weeklyTrends: ReturnType<typeof computeWeeklyTrends>;
  latestMondayDate: string;
  mondayRequiredCount: number;
  mondayLoggedCount: number;
  pendingMondayMeters: MeterDefinition[];
  loggedMondayMeters: MeterDefinition[];
  fliers: ExecutiveFlierNotice[];
  operationalNotes: ExecutiveOperationalNote[];
  tariffAssumptions: { label: string; value: string; detail: string }[];
  redFlags: ExecutiveRedFlag[];
  recommendations: ExecutiveRecommendation[];
  meterSummaries: MeterLedgerSummaryRow[];
  weeklyWaterSorted: WaterWeeklyReading[];
  dailyWaterSorted: WaterDailyReading[];
  postpaidSorted: ElectricityPostpaidReading[];
  prepaidSorted: ElectricityPrepaidToken[];
}

const CATEGORY_LABELS: Record<MeterCategory, string> = {
  water_weekly: 'Weekly Water',
  water_daily_special: 'Daily Water (TTA/WRA)',
  electricity_postpaid: 'Postpaid Power',
  electricity_prepaid: 'Prepaid Power',
};

function fmtNum(val: number, decimals: number = 1): string {
  return new Intl.NumberFormat('en-KE', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(val);
}

function fmtKsh(val: number): string {
  return `KSh ${new Intl.NumberFormat('en-KE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(val)}`;
}

function formatDateReadable(isoDate: string): string {
  if (!isoDate) return 'N/A';
  const match = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return isoDate;
  const [, y, m, d] = match;
  const months = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
  ];
  const idx = parseInt(m, 10) - 1;
  return `${parseInt(d, 10)} ${months[idx] || m} ${y}`;
}

export function buildExecutiveReportData(
  activeMeters: MeterDefinition[],
  weeklyWater: WaterWeeklyReading[],
  dailyWater: WaterDailyReading[],
  postpaidPower: ElectricityPostpaidReading[],
  prepaidTokens: ElectricityPrepaidToken[]
): ExecutiveReportData {
  const now = new Date();
  const generatedAtIso = now.toISOString();
  const generatedAtLabel = now.toLocaleString('en-KE', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });

  const waterMetersCount = activeMeters.filter((m) =>
    m.category.startsWith('water')
  ).length;
  const powerMetersCount = activeMeters.filter((m) =>
    m.category.startsWith('electricity')
  ).length;

  const baseTotals = computeUtilityTotals(
    weeklyWater,
    dailyWater,
    postpaidPower,
    prepaidTokens
  );
  const totals = {
    ...baseTotals,
    waterBillableValueKsh: baseTotals.totalWaterM3 * WATER_BILLING_RATE_KSH,
  };

  const weeklyTrends = computeWeeklyTrends(weeklyWater, postpaidPower);

  // Determine overall reporting period bounds across all 4 datasets
  const allDates: string[] = [
    ...weeklyWater.map((r) => r.date),
    ...dailyWater.map((r) => r.date),
    ...postpaidPower.map((r) => r.date),
    ...prepaidTokens.map((r) => r.date),
  ].filter((d) => Boolean(d && /^\d{4}-\d{2}-\d{2}/.test(d)));

  allDates.sort();
  const periodStart = allDates[0] || generatedAtIso.slice(0, 10);
  const periodEnd = allDates[allDates.length - 1] || generatedAtIso.slice(0, 10);
  const periodLabel =
    allDates.length > 0
      ? `${formatDateReadable(periodStart)} - ${formatDateReadable(periodEnd)}`
      : 'No Recorded Period';

  // Sort copies for clean presentation
  const weeklyWaterSorted = [...weeklyWater].sort((a, b) =>
    b.date.localeCompare(a.date)
  );
  const dailyWaterSorted = [...dailyWater].sort((a, b) =>
    b.date.localeCompare(a.date)
  );
  const postpaidSorted = [...postpaidPower].sort((a, b) =>
    b.date.localeCompare(a.date)
  );
  const prepaidSorted = [...prepaidTokens].sort((a, b) =>
    b.date.localeCompare(a.date)
  );

  // Monday routine compliance check
  const latestMondayDate =
    weeklyWaterSorted[0]?.date || postpaidSorted[0]?.date || periodEnd;
  const mondayWaterMeters = activeMeters.filter(
    (m) => m.category === 'water_weekly'
  );
  const mondayPowerMeters = activeMeters.filter(
    (m) => m.category === 'electricity_postpaid'
  );
  const mondayAllMeters = [...mondayWaterMeters, ...mondayPowerMeters];

  const completedWaterIds = new Set(
    weeklyWater
      .filter((r) => r.date === latestMondayDate)
      .map((r) => r.meterId)
  );
  const completedPowerIds = new Set(
    postpaidPower
      .filter((r) => r.date === latestMondayDate)
      .map((r) => r.meterId)
  );

  const loggedMondayMeters: MeterDefinition[] = [];
  const pendingMondayMeters: MeterDefinition[] = [];
  mondayAllMeters.forEach((m) => {
    const isDone =
      m.category === 'water_weekly'
        ? completedWaterIds.has(m.id)
        : completedPowerIds.has(m.id);
    if (isDone) {
      loggedMondayMeters.push(m);
    } else {
      pendingMondayMeters.push(m);
    }
  });

  // Build per-meter ledger summary across all active meters
  const meterSummaries: MeterLedgerSummaryRow[] = activeMeters.map((m) => {
    if (m.category === 'water_weekly') {
      const rows = weeklyWaterSorted.filter((r) => r.meterId === m.id);
      const totalUsage = rows.reduce((s, r) => s + (r.consumption || 0), 0);
      const latest = rows[0];
      return {
        meterId: m.id,
        meterName: m.name,
        meterNumber: m.meterNumber || '-',
        category: m.category,
        categoryLabel: CATEGORY_LABELS[m.category],
        location: m.location,
        schedule: m.schedule,
        unit: 'm3',
        recordsCount: rows.length,
        totalUsage,
        latestDate: latest?.date || '-',
        latestReadingValue: latest ? `${fmtNum(latest.endReading, 2)} m3` : 'No readings',
        estimatedValueKsh: totalUsage * DEFAULT_WATER_RATE_PER_M3,
        status: rows.length > 0 ? 'Active' : 'No Logs',
      };
    }

    if (m.category === 'water_daily_special') {
      const rows = dailyWaterSorted.filter((r) => r.meterId === m.id);
      const totalUsage = rows.reduce(
        (s, r) => s + (r.totalConsumption || 0),
        0
      );
      const latest = rows[0];
      return {
        meterId: m.id,
        meterName: m.name,
        meterNumber: m.meterNumber || '-',
        category: m.category,
        categoryLabel: CATEGORY_LABELS[m.category],
        location: m.location,
        schedule: m.schedule,
        unit: 'm3',
        recordsCount: rows.length,
        totalUsage,
        latestDate: latest?.date || '-',
        latestReadingValue: latest ? `${fmtNum(latest.endReading, 1)} m3` : 'No readings',
        estimatedValueKsh: totalUsage * DEFAULT_WATER_RATE_PER_M3,
        status: rows.length > 0 ? 'Active' : 'No Logs',
      };
    }

    if (m.category === 'electricity_postpaid') {
      const rows = postpaidSorted.filter((r) => r.meterId === m.id);
      const totalUsage = rows.reduce((s, r) => s + (r.consumption || 0), 0);
      const totalCost = rows.reduce((s, r) => s + (r.billAmountKsh || 0), 0);
      const latest = rows[0];
      return {
        meterId: m.id,
        meterName: m.name,
        meterNumber: m.meterNumber || '-',
        category: m.category,
        categoryLabel: CATEGORY_LABELS[m.category],
        location: m.location,
        schedule: m.schedule,
        unit: 'kWh',
        recordsCount: rows.length,
        totalUsage,
        latestDate: latest?.date || '-',
        latestReadingValue: latest ? `${fmtNum(latest.endReading, 1)} kWh` : 'No readings',
        estimatedValueKsh: totalCost,
        status: rows.length > 0 ? 'Active' : 'No Logs',
      };
    }

    // electricity_prepaid
    const rows = prepaidSorted.filter((r) => r.meterId === m.id);
    const totalUsage = rows.reduce((s, r) => s + (r.tokenUnitsKwh || 0), 0);
    const totalCost = rows.reduce((s, r) => s + (r.grossAmountKsh || 0), 0);
    const latest = rows[0];
    return {
      meterId: m.id,
      meterName: m.name,
      meterNumber: m.meterNumber || '-',
      category: m.category,
      categoryLabel: CATEGORY_LABELS[m.category],
      location: m.location,
      schedule: m.schedule,
      unit: 'kWh',
      recordsCount: rows.length,
      totalUsage,
      latestDate: latest?.date || '-',
      latestReadingValue: latest
        ? `${fmtNum(latest.tokenUnitsKwh, 1)} kWh`
        : 'No tokens',
      estimatedValueKsh: totalCost,
      status: rows.length > 0 ? 'Active' : 'No Logs',
    };
  });

  // Red Flags & Anomaly Aggregation
  const redFlags: ExecutiveRedFlag[] = [];
  const meterMap = new Map(activeMeters.map((m) => [m.id, m]));

  // 1. Statistical anomalies via detectAnomalies
  const rawAnomalies = detectAnomalies(weeklyWater, dailyWater, postpaidPower);
  rawAnomalies.forEach((a) => {
    const unit = a.category.startsWith('water') ? 'm3' : 'kWh';
    redFlags.push({
      id: `rf-anom-${a.id}`,
      severity: a.severity,
      categoryLabel: CATEGORY_LABELS[a.category],
      meterId: a.meterId,
      meterName: a.meterName,
      date: a.date,
      observedLabel: `${fmtNum(a.readingValue, 1)} ${unit}`,
      baselineLabel: `${fmtNum(a.baselineValue, 1)} ${unit}`,
      deviationLabel: `+${a.percentageDiff}%`,
      summary: a.message.replace(/m³/g, 'm3'),
    });
  });

  // 2. Negative consumption / rollover or missing closing readings
  weeklyWaterSorted.forEach((r) => {
    const meter = meterMap.get(r.meterId);
    if (!meter) return;
    if (r.consumption < 0) {
      redFlags.push({
        id: `rf-neg-w-${r.id}`,
        severity: 'high',
        categoryLabel: 'Data Integrity / Reset',
        meterId: r.meterId,
        meterName: meter.name,
        date: r.date,
        observedLabel: `${fmtNum(r.consumption, 2)} m3`,
        baselineLabel: `${fmtNum(meter.targetBaselineConsumption || 0, 1)} m3`,
        deviationLabel: 'NEGATIVE',
        summary: `Negative consumption recorded (Start ${fmtNum(r.previousReading, 2)} -> End ${fmtNum(r.endReading, 2)} m3). Likely missed closing reading, meter swap, or entry error requiring audit.`,
      });
    } else if (
      r.previousReading === 0 &&
      r.endReading > (meter.targetBaselineConsumption || 50) * 3
    ) {
      redFlags.push({
        id: `rf-catchup-w-${r.id}`,
        severity: 'medium',
        categoryLabel: 'Missing Prior Opening',
        meterId: r.meterId,
        meterName: meter.name,
        date: r.date,
        observedLabel: `${fmtNum(r.consumption, 1)} m3`,
        baselineLabel: `${fmtNum(meter.targetBaselineConsumption || 0, 1)} m3`,
        deviationLabel: 'NO START',
        summary: `Opening reading missing/zero (End ${fmtNum(r.endReading, 1)} m3), inflating single-week catch-up total after a missed cycle.`,
      });
    }
  });

  // 3. Sharp Week-over-Week drops/spikes across aggregated farm weekly cycles
  weeklyTrends.forEach((t, idx) => {
    if (idx === 0) return;
    if (t.waterWoWPct <= -40) {
      redFlags.push({
        id: `rf-wow-drop-${t.date}`,
        severity: 'medium',
        categoryLabel: 'WoW Swing',
        meterId: 'farm-weekly-water',
        meterName: 'Farm Weekly Water Aggregate',
        date: t.date,
        observedLabel: `${fmtNum(t.waterM3, 1)} m3`,
        baselineLabel: `${fmtNum(weeklyTrends[idx - 1].waterM3, 1)} m3`,
        deviationLabel: `${t.waterWoWPct.toFixed(1)}%`,
        summary: `Abrupt ${Math.abs(t.waterWoWPct).toFixed(1)}% Week-over-Week drop; verify missed meter logs or negative rollover distortion.`,
      });
    }
  });

  // 4. Pending / Unlogged Routine Monday Meters
  pendingMondayMeters.forEach((m) => {
    const totalCount =
      meterSummaries.find((ms) => ms.meterId === m.id)?.recordsCount || 0;
    redFlags.push({
      id: `rf-pending-${m.id}`,
      severity: totalCount === 0 ? 'high' : 'medium',
      categoryLabel: 'Monday Compliance',
      meterId: m.id,
      meterName: m.name,
      date: latestMondayDate,
      observedLabel: totalCount === 0 ? '0 Logs' : 'Pending Cycle',
      baselineLabel: 'Monday Routine',
      deviationLabel: 'UNLOGGED',
      summary:
        totalCount === 0
          ? `Active Monday-scheduled meter has zero recorded readings across the entire ledger period.`
          : `Routine reading missing for latest Monday cycle (${latestMondayDate}).`,
    });
  });

  // 5. Prepaid / Daily meters with zero readings in fleet
  meterSummaries
    .filter(
      (ms) =>
        ms.status === 'No Logs' &&
        !pendingMondayMeters.some((pm) => pm.id === ms.meterId)
    )
    .forEach((ms) => {
      redFlags.push({
        id: `rf-empty-${ms.meterId}`,
        severity: 'low',
        categoryLabel: 'Coverage Gap',
        meterId: ms.meterId,
        meterName: ms.meterName,
        date: periodEnd,
        observedLabel: '0 Records',
        baselineLabel: ms.schedule,
        deviationLabel: 'NO DATA',
        summary: `Active meter (${ms.categoryLabel}) currently has no recorded entries in the selected tracking dataset.`,
      });
    });

  // Deduplicate by id & sort: High -> Medium -> Low, then date descending
  const severityWeight: Record<RedFlagSeverity, number> = {
    high: 0,
    medium: 1,
    low: 2,
  };
  redFlags.sort((a, b) => {
    const sw = severityWeight[a.severity] - severityWeight[b.severity];
    if (sw !== 0) return sw;
    return b.date.localeCompare(a.date);
  });

  // Flier / Callout Notices
  const pendingNames = pendingMondayMeters.map((m) => m.name);
  const fliers: ExecutiveFlierNotice[] = [
    {
      id: 'flier-monday-compliance',
      tone: pendingMondayMeters.length > 0 ? 'amber' : 'emerald',
      badge: 'MONDAY COMPLIANCE NOTICE',
      title: `Routine Monday Recording: ${loggedMondayMeters.length} of ${mondayAllMeters.length} Required Meters Logged (${formatDateReadable(latestMondayDate)})`,
      body:
        pendingMondayMeters.length > 0
          ? `Routine field inspections require readings from all ${mondayWaterMeters.length} weekly water meters and ${mondayPowerMeters.length} commercial postpaid power meters every Monday. Pending meters require immediate field capture to close billing blind spots.`
          : `All ${mondayAllMeters.length} routine Monday meters have completed readings for the latest Monday cycle.`,
      highlights:
        pendingNames.length > 0
          ? [`Pending capture: ${pendingNames.join(', ')}`]
          : ['100% Monday checklist compliance achieved for latest cycle.'],
    },
    {
      id: 'flier-billing-cycles',
      tone: 'cyan',
      badge: 'BILLING CYCLE DIRECTIVE',
      title: 'Standard Monthly vs. TTA Bi-Monthly Water Invoicing Schedule',
      body: `All standard water meters operate on a full calendar-month billing cycle (1st to End of Month) billed at KSh ${WATER_BILLING_RATE_KSH.toFixed(2)}/m3. TTA Water Meter operates on an automated bi-monthly split cycle (1st-15th and 16th-End of Month) to control high-volume river extraction costs.`,
      highlights: [
        `Total Metered Water Volume: ${fmtNum(totals.totalWaterM3, 1)} m3 (Billable Value @ KSh 150/m3: ${fmtKsh(totals.waterBillableValueKsh)})`,
      ],
    },
    {
      id: 'flier-tariff-reconciliation',
      tone: 'emerald',
      badge: 'TARIFF & COST CONTROL',
      title: 'Operational Valuation vs. Standard Tenant/Section Billing Rate',
      body: `Executive ledger analytics value water baseline overhead at KSh ${DEFAULT_WATER_RATE_PER_M3.toFixed(2)}/m3 (Kiambu/Nairobi bulk benchmark), whereas tenant/section invoices bill at KSh ${WATER_BILLING_RATE_KSH.toFixed(2)}/m3 (+KSh ${(WATER_BILLING_RATE_KSH - DEFAULT_WATER_RATE_PER_M3).toFixed(2)}/m3 recovery margin). Postpaid KPLC power tracks at KSh ${DEFAULT_POSTPAID_TARIFF_KSH.toFixed(2)}/kWh.`,
      highlights: [
        `Blended Power Rate: ${totals.effectiveElectCostPerKwh > 0 ? fmtKsh(totals.effectiveElectCostPerKwh) + '/kWh' : 'N/A'}`,
      ],
    },
  ];

  // Dynamic Actionable Recommendations
  const recommendations: ExecutiveRecommendation[] = [];

  const waterSpikeMeters = Array.from(
    new Set(
      rawAnomalies
        .filter((a) => a.category.startsWith('water'))
        .map((a) => a.meterName)
    )
  );
  if (waterSpikeMeters.length > 0) {
    recommendations.push({
      id: 'rec-water-leaks',
      priority: 'High',
      area: 'Water Leak & Valve Audit',
      title: 'Inspect high-spike water lines, gate valves, and lateral distribution joints',
      action: `Perform physical pressure & line-walk inspections on meters triggering >25% baseline spikes. Check for leaking gate valves, burst PVC irrigation laterals, or uncalibrated weir flow shifts.`,
      targetMeters: waterSpikeMeters.join(', '),
    });
  }

  const integrityFlags = redFlags.filter(
    (rf) =>
      rf.categoryLabel === 'Data Integrity / Reset' ||
      rf.categoryLabel === 'Missing Prior Opening'
  );
  if (integrityFlags.length > 0) {
    const affected = Array.from(new Set(integrityFlags.map((f) => f.meterName)));
    recommendations.push({
      id: 'rec-data-audit',
      priority: 'High',
      area: 'Ledger Integrity & Calibration',
      title: 'Reconcile negative consumption rows and missed intermediate readings',
      action: `Verify opening/closing counter registers where missed weeks caused negative (-m3) jumps or catch-up spikes. Mark confirmed meter swaps with the Rollover flag so WoW trends remain accurate.`,
      targetMeters: affected.join(', '),
    });
  }

  if (pendingMondayMeters.length > 0) {
    recommendations.push({
      id: 'rec-monday-ops',
      priority: 'Medium',
      area: 'Monday Routine Discipline',
      title: 'Enforce complete Monday morning sign-off across all 9 scheduled meters',
      action: `Assign field technicians to capture Camp 6 Water and KPLC Postpaid substation readings every Monday before 10:00 AM so weekly cost-per-cycle tracking reflects 100% of farm pump and water load.`,
      targetMeters: pendingMondayMeters.map((m) => m.name).join(', '),
    });
  }

  const powerSpikeMeters = Array.from(
    new Set(
      rawAnomalies
        .filter((a) => a.category === 'electricity_postpaid')
        .map((a) => a.meterName)
    )
  );
  if (powerSpikeMeters.length > 0) {
    recommendations.push({
      id: 'rec-power-pumps',
      priority: 'Medium',
      area: 'Borehole & Substation Load',
      title: 'Check 3-phase pump motor draw and pumping runtime schedules',
      action: `Elevated kWh consumption above target baseline warrants checking borehole pump amperage, phase balance, and off-peak pumping timers.`,
      targetMeters: powerSpikeMeters.join(', '),
    });
  }

  recommendations.push({
    id: 'rec-billing-workflow',
    priority: 'Standard',
    area: 'Billing & Revenue Recovery',
    title: 'Standardize End-of-Month (EOM) & TTA bi-monthly PDF invoice issuance',
    action: `Run automated EOM invoice batches at KSh ${WATER_BILLING_RATE_KSH.toFixed(2)}/m3 using the Water Billing module on the 16th (TTA mid-month) and month-end (all meters) to align utility recoveries with farm overheads.`,
    targetMeters: 'All Active Water Meters (TTA Bi-Monthly + Standard Monthly)',
  });

  // Tariff assumptions & Operational Notes
  const tariffAssumptions = [
    {
      label: 'Operational Water Valuation Rate',
      value: `KSh ${DEFAULT_WATER_RATE_PER_M3.toFixed(2)} / m3`,
      detail: 'Used for internal estate overhead analytics & WoW cycle valuations',
    },
    {
      label: 'Standard Water Invoicing Tariff',
      value: `KSh ${WATER_BILLING_RATE_KSH.toFixed(2)} / m3`,
      detail: 'Applied to Monthly & TTA Bi-Monthly itemized Water Invoices',
    },
    {
      label: 'KPLC Commercial Postpaid Tariff',
      value: `KSh ${DEFAULT_POSTPAID_TARIFF_KSH.toFixed(2)} / kWh`,
      detail: 'Baseline commercial 3-phase power rate for pump houses & substations',
    },
    {
      label: 'Blended Power Rate (Actual)',
      value:
        totals.effectiveElectCostPerKwh > 0
          ? `KSh ${fmtNum(totals.effectiveElectCostPerKwh, 2)} / kWh`
          : 'No Power Data',
      detail: 'Total electricity cost (postpaid + prepaid gross) / total kWh',
    },
  ];

  // Collect custom reading notes recorded by operators (capped concisely)
  const operationalNotes: ExecutiveOperationalNote[] = [];
  const seenNoteKeys = new Set<string>();

  const pushNote = (source: string, date: string, rawNote?: string) => {
    const cleaned = (rawNote || '').trim();
    if (!cleaned) return;
    const key = `${source}|${cleaned}`;
    if (seenNoteKeys.has(key)) return;
    seenNoteKeys.add(key);
    operationalNotes.push({ source, date, note: cleaned });
  };

  weeklyWaterSorted.forEach((r) =>
    pushNote(meterMap.get(r.meterId)?.name || r.meterId, r.date, r.notes)
  );
  dailyWaterSorted.forEach((r) =>
    pushNote(meterMap.get(r.meterId)?.name || r.meterId, r.date, r.notes)
  );
  postpaidSorted.forEach((r) =>
    pushNote(meterMap.get(r.meterId)?.name || r.meterId, r.date, r.notes)
  );
  prepaidSorted.forEach((r) =>
    pushNote(meterMap.get(r.meterId)?.name || r.meterId, r.date, r.notes)
  );

  // Also add meter catalog design notes for quick executive context if fewer than 6 field notes exist
  if (operationalNotes.length < 4) {
    activeMeters.slice(0, 6).forEach((m) => {
      if (m.notes) {
        pushNote(m.name, 'Registry Spec', m.notes);
      }
    });
  }

  return {
    generatedAtIso,
    generatedAtLabel,
    periodStart,
    periodEnd,
    periodLabel,
    activeMeters,
    waterMetersCount,
    powerMetersCount,
    totalRecordsCount:
      weeklyWater.length +
      dailyWater.length +
      postpaidPower.length +
      prepaidTokens.length,
    totals,
    weeklyTrends,
    latestMondayDate,
    mondayRequiredCount: mondayAllMeters.length,
    mondayLoggedCount: loggedMondayMeters.length,
    pendingMondayMeters,
    loggedMondayMeters,
    fliers,
    operationalNotes: operationalNotes.slice(0, 14),
    tariffAssumptions,
    redFlags,
    recommendations,
    meterSummaries,
    weeklyWaterSorted,
    dailyWaterSorted,
    postpaidSorted,
    prepaidSorted,
  };
}

// ---------------------------------------------------------------------------
// Crisp HTML5 Canvas Chart Generators (2x Resolution PNG Data URLs)
// ---------------------------------------------------------------------------

function createHiDpiCanvas(width: number, height: number): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} {
  const canvas = document.createElement('canvas');
  const scale = 2;
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(scale, scale);

  // Solid crisp white background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);
  return { canvas, ctx };
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function truncateText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let truncated = text;
  while (truncated.length > 3 && ctx.measureText(truncated + '...').width > maxWidth) {
    truncated = truncated.slice(0, -1);
  }
  return truncated + '...';
}

/**
 * Chart 1: Dual Donut Chart (Left: Utility Category Spend Share | Right: Top Meters Cost Share)
 */
function renderSpendShareDonutChart(data: ExecutiveReportData): string {
  const W = 920;
  const H = 400;
  const { canvas, ctx } = createHiDpiCanvas(W, H);

  // Outer card frame
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1;
  drawRoundedRect(ctx, 1, 1, W - 2, H - 2, 10);
  ctx.stroke();

  // Header
  ctx.fillStyle = '#0F172A';
  ctx.font = 'bold 14px system-ui, -apple-system, sans-serif';
  ctx.fillText('Utility Spend & Allocation Breakdown (KSh)', 20, 28);
  ctx.fillStyle = '#64748B';
  ctx.font = '11px system-ui, -apple-system, sans-serif';
  ctx.fillText(
    `Combined Recorded Spend: ${fmtKsh(data.totals.combinedTotalCostKsh)} across ${data.activeMeters.length} active meters`,
    20,
    46
  );

  // Vertical divider between left and right donuts
  ctx.strokeStyle = '#F1F5F9';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(W / 2, 62);
  ctx.lineTo(W / 2, H - 18);
  ctx.stroke();

  // --- LEFT DONUT: Water vs Power Categories ---
  const weeklyWaterCost =
    data.totals.totalWaterWeeklyM3 * DEFAULT_WATER_RATE_PER_M3;
  const dailyWaterCost =
    data.totals.totalWaterDailyM3 * DEFAULT_WATER_RATE_PER_M3;
  const postpaidCost = data.totals.totalPostpaidCostKsh;
  const prepaidCost = data.totals.totalPrepaidGrossKsh;

  const leftSlices = [
    {
      label: `Weekly Water (${fmtNum(data.totals.totalWaterWeeklyM3, 0)} m3)`,
      value: Math.max(0, weeklyWaterCost),
      color: '#0891B2',
    },
    {
      label: `Daily Water TTA/WRA (${fmtNum(data.totals.totalWaterDailyM3, 0)} m3)`,
      value: Math.max(0, dailyWaterCost),
      color: '#06B6D4',
    },
    {
      label: `Postpaid Power (${fmtNum(data.totals.totalPostpaidKwh, 0)} kWh)`,
      value: Math.max(0, postpaidCost),
      color: '#D97706',
    },
    {
      label: `Prepaid Tokens (${fmtNum(data.totals.totalPrepaidUnitsKwh, 0)} kWh)`,
      value: Math.max(0, prepaidCost),
      color: '#059669',
    },
  ];

  drawDonutPanel(ctx, {
    x: 20,
    y: 66,
    width: W / 2 - 36,
    title: '1A. Spend by Utility Category',
    centerLabel: 'TOTAL SPEND',
    centerValue: fmtKsh(data.totals.combinedTotalCostKsh),
    slices: leftSlices,
  });

  // --- RIGHT DONUT: Top 5 Meters by Estimated Cost + Others ---
  const sortedMetersByCost = [...data.meterSummaries]
    .filter((m) => m.estimatedValueKsh > 0)
    .sort((a, b) => b.estimatedValueKsh - a.estimatedValueKsh);

  const palette = ['#0F172A', '#059669', '#0891B2', '#D97706', '#6366F1', '#94A3B8'];
  const top5 = sortedMetersByCost.slice(0, 5);
  const othersSum = sortedMetersByCost
    .slice(5)
    .reduce((acc, m) => acc + m.estimatedValueKsh, 0);

  const rightSlices = top5.map((m, idx) => ({
    label: m.meterName,
    value: m.estimatedValueKsh,
    color: palette[idx],
  }));
  if (othersSum > 0) {
    rightSlices.push({
      label: `Other ${sortedMetersByCost.length - 5} Meters`,
      value: othersSum,
      color: palette[5],
    });
  }

  drawDonutPanel(ctx, {
    x: W / 2 + 16,
    y: 66,
    width: W / 2 - 36,
    title: '1B. Top Meters by Utility Cost Share',
    centerLabel: 'TOP 5 + OTHERS',
    centerValue: `${sortedMetersByCost.length} Active`,
    slices: rightSlices,
  });

  return canvas.toDataURL('image/png');
}

function drawDonutPanel(
  ctx: CanvasRenderingContext2D,
  opts: {
    x: number;
    y: number;
    width: number;
    title: string;
    centerLabel: string;
    centerValue: string;
    slices: { label: string; value: number; color: string }[];
  }
) {
  ctx.fillStyle = '#334155';
  ctx.font = 'bold 12px system-ui, -apple-system, sans-serif';
  ctx.fillText(opts.title, opts.x, opts.y + 10);

  const total = opts.slices.reduce((s, sl) => s + sl.value, 0);
  const cx = opts.x + 92;
  const cy = opts.y + 115;
  const outerR = 78;
  const innerR = 46;

  if (total <= 0) {
    ctx.beginPath();
    ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
    ctx.arc(cx, cy, innerR, 0, Math.PI * 2, true);
    ctx.fillStyle = '#E2E8F0';
    ctx.fill();
  } else {
    let startAngle = -Math.PI / 2;
    opts.slices.forEach((sl) => {
      if (sl.value <= 0) return;
      const sliceAngle = (sl.value / total) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(cx, cy, outerR, startAngle, startAngle + sliceAngle);
      ctx.arc(cx, cy, innerR, startAngle + sliceAngle, startAngle, true);
      ctx.closePath();
      ctx.fillStyle = sl.color;
      ctx.fill();
      // Thin white separator
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      startAngle += sliceAngle;
    });
  }

  // Center Donut Text
  ctx.fillStyle = '#64748B';
  ctx.font = 'bold 8.5px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(opts.centerLabel, cx, cy - 4);
  ctx.fillStyle = '#0F172A';
  ctx.font = 'bold 11px system-ui, -apple-system, sans-serif';
  ctx.fillText(truncateText(ctx, opts.centerValue, innerR * 1.85), cx, cy + 12);
  ctx.textAlign = 'left';

  // Legend below or to right of donut
  const legendX = opts.x + 190;
  let legendY = opts.y + 42;
  const maxLabelW = opts.width - 196;

  opts.slices.forEach((sl) => {
    const pct = total > 0 ? ((sl.value / total) * 100).toFixed(1) : '0.0';
    ctx.fillStyle = sl.color;
    drawRoundedRect(ctx, legendX, legendY - 8, 10, 10, 2);
    ctx.fill();

    ctx.fillStyle = '#1E293B';
    ctx.font = 'bold 10.5px system-ui, -apple-system, sans-serif';
    ctx.fillText(truncateText(ctx, sl.label, maxLabelW), legendX + 16, legendY);

    ctx.fillStyle = '#64748B';
    ctx.font = '10px system-ui, -apple-system, sans-serif';
    ctx.fillText(`${fmtKsh(sl.value)} (${pct}%)`, legendX + 16, legendY + 13);

    legendY += 34;
  });
}

/**
 * Chart 2: Horizontal Bar Chart comparing all Active Meters (Cost + Consumption)
 */
function renderMeterComparisonBarChart(data: ExecutiveReportData): string {
  const rows = [...data.meterSummaries].sort(
    (a, b) => b.estimatedValueKsh - a.estimatedValueKsh
  );
  const W = 920;
  const rowH = 26;
  const headerH = 74;
  const footerH = 34;
  const H = Math.max(360, headerH + rows.length * rowH + footerH);

  const { canvas, ctx } = createHiDpiCanvas(W, H);

  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1;
  drawRoundedRect(ctx, 1, 1, W - 2, H - 2, 10);
  ctx.stroke();

  // Header
  ctx.fillStyle = '#0F172A';
  ctx.font = 'bold 14px system-ui, -apple-system, sans-serif';
  ctx.fillText(
    'All-Meters Consumption & Estimated Spend Comparison',
    20,
    28
  );
  ctx.fillStyle = '#64748B';
  ctx.font = '11px system-ui, -apple-system, sans-serif';
  ctx.fillText(
    `Estimated utility value (KSh) and cumulative consumption across all ${rows.length} active meters`,
    20,
    46
  );

  // Legend pills top right
  const legends = [
    { label: 'Weekly Water', color: '#0891B2' },
    { label: 'Daily Water', color: '#0284C7' },
    { label: 'Postpaid Power', color: '#D97706' },
    { label: 'Prepaid Power', color: '#059669' },
  ];
  let lx = W - 430;
  legends.forEach((lg) => {
    ctx.fillStyle = lg.color;
    drawRoundedRect(ctx, lx, 20, 9, 9, 2);
    ctx.fill();
    ctx.fillStyle = '#334155';
    ctx.font = '10px system-ui, -apple-system, sans-serif';
    ctx.fillText(lg.label, lx + 13, 28);
    lx += 102;
  });

  const maxCost = Math.max(...rows.map((r) => r.estimatedValueKsh), 1);
  const labelColW = 245;
  const barStartX = 265;
  const barMaxW = W - barStartX - 185;

  // Vertical reference gridlines
  ctx.strokeStyle = '#F1F5F9';
  ctx.lineWidth = 1;
  for (let g = 0; g <= 4; g++) {
    const gx = barStartX + (barMaxW * g) / 4;
    ctx.beginPath();
    ctx.moveTo(gx, headerH - 8);
    ctx.lineTo(gx, H - footerH + 4);
    ctx.stroke();

    ctx.fillStyle = '#94A3B8';
    ctx.font = '9.5px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    const val = (maxCost * g) / 4;
    const label = val >= 1000 ? `${Math.round(val / 1000)}k` : `${Math.round(val)}`;
    ctx.fillText(`KSh ${label}`, gx, H - 14);
  }
  ctx.textAlign = 'left';

  const colorForCategory = (c: MeterCategory) => {
    if (c === 'water_weekly') return '#0891B2';
    if (c === 'water_daily_special') return '#0284C7';
    if (c === 'electricity_postpaid') return '#D97706';
    return '#059669';
  };

  rows.forEach((m, i) => {
    const ry = headerH + i * rowH;

    // Alternating subtle row tint
    if (i % 2 === 0) {
      ctx.fillStyle = '#F8FAFC';
      ctx.fillRect(16, ry, W - 32, rowH - 2);
    }

    // Meter name
    ctx.fillStyle = '#1E293B';
    ctx.font = 'bold 10.5px system-ui, -apple-system, sans-serif';
    ctx.fillText(truncateText(ctx, m.meterName, labelColW - 12), 24, ry + 16);

    // Bar background track
    ctx.fillStyle = '#E2E8F0';
    drawRoundedRect(ctx, barStartX, ry + 6, barMaxW, 13, 3);
    ctx.fill();

    // Actual value bar
    const ratio = m.estimatedValueKsh > 0 ? m.estimatedValueKsh / maxCost : 0;
    const bw = m.estimatedValueKsh > 0 ? Math.max(4, ratio * barMaxW) : 0;
    if (bw > 0) {
      ctx.fillStyle = colorForCategory(m.category);
      drawRoundedRect(ctx, barStartX, ry + 6, bw, 13, 3);
      ctx.fill();
    }

    // Right value label
    ctx.fillStyle = m.estimatedValueKsh > 0 ? '#0F172A' : '#94A3B8';
    ctx.font = 'bold 10px system-ui, -apple-system, sans-serif';
    const valStr =
      m.estimatedValueKsh > 0
        ? `${fmtKsh(m.estimatedValueKsh)} (${fmtNum(m.totalUsage, 1)} ${m.unit})`
        : '0 logs';
    ctx.fillText(valStr, barStartX + barMaxW + 10, ry + 16);
  });

  return canvas.toDataURL('image/png');
}

/**
 * Chart 3: Line / Trend Chart — Weekly Water Consumption & Spend Trajectory
 */
function renderWeeklyTrendLineChart(data: ExecutiveReportData): string {
  const W = 920;
  const H = 340;
  const { canvas, ctx } = createHiDpiCanvas(W, H);

  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1;
  drawRoundedRect(ctx, 1, 1, W - 2, H - 2, 10);
  ctx.stroke();

  ctx.fillStyle = '#0F172A';
  ctx.font = 'bold 14px system-ui, -apple-system, sans-serif';
  ctx.fillText('Week-over-Week (WoW) Water Consumption & Spend Trend', 20, 28);
  ctx.fillStyle = '#64748B';
  ctx.font = '11px system-ui, -apple-system, sans-serif';
  ctx.fillText(
    `Aggregated Monday cycles (${data.weeklyTrends.length} evaluated weeks)`,
    20,
    46
  );

  // Legend
  ctx.fillStyle = '#0891B2';
  ctx.fillRect(W - 350, 22, 14, 3);
  ctx.fillStyle = '#334155';
  ctx.font = 'bold 10.5px system-ui, -apple-system, sans-serif';
  ctx.fillText('Water Draw (m3)', W - 330, 27);

  ctx.fillStyle = '#059669';
  ctx.fillRect(W - 210, 22, 14, 3);
  ctx.fillStyle = '#334155';
  ctx.fillText('Total Cycle Spend (KSh)', W - 190, 27);

  const trends = data.weeklyTrends;
  if (trends.length === 0) {
    ctx.fillStyle = '#94A3B8';
    ctx.font = '13px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('No weekly trend cycles logged yet.', W / 2, H / 2);
    ctx.textAlign = 'left';
    return canvas.toDataURL('image/png');
  }

  const padL = 64;
  const padR = 76;
  const padT = 70;
  const padB = 56;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const waterVals = trends.map((t) => t.waterM3);
  const spendVals = trends.map((t) => t.totalCost);

  const minW = Math.min(0, ...waterVals);
  const maxW = Math.max(10, ...waterVals) * 1.15;
  const minS = Math.min(0, ...spendVals);
  const maxS = Math.max(100, ...spendVals) * 1.15;

  // Horizontal gridlines & dual Y-axes
  ctx.font = '10px system-ui, -apple-system, sans-serif';
  for (let i = 0; i <= 4; i++) {
    const gy = padT + (plotH * i) / 4;
    ctx.strokeStyle = '#F1F5F9';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padL, gy);
    ctx.lineTo(padL + plotW, gy);
    ctx.stroke();

    // Left Y label (Water m3)
    const wVal = maxW - ((maxW - minW) * i) / 4;
    ctx.fillStyle = '#0891B2';
    ctx.textAlign = 'right';
    ctx.fillText(`${fmtNum(wVal, 0)} m3`, padL - 8, gy + 3);

    // Right Y label (Total Spend KSh)
    const sVal = maxS - ((maxS - minS) * i) / 4;
    ctx.fillStyle = '#059669';
    ctx.textAlign = 'left';
    const sTxt =
      sVal >= 1000 ? `${(sVal / 1000).toFixed(1)}k` : `${Math.round(sVal)}`;
    ctx.fillText(`KSh ${sTxt}`, padL + plotW + 8, gy + 3);
  }
  ctx.textAlign = 'left';

  // Zero baseline if negative values exist
  if (minW < 0) {
    const zeroY = padT + ((maxW - 0) / (maxW - minW)) * plotH;
    ctx.strokeStyle = '#CBD5E1';
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(padL, zeroY);
    ctx.lineTo(padL + plotW, zeroY);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  const getX = (idx: number) =>
    trends.length === 1
      ? padL + plotW / 2
      : padL + (idx / (trends.length - 1)) * plotW;

  const getWaterY = (val: number) =>
    padT + ((maxW - val) / (maxW - minW || 1)) * plotH;

  const getSpendY = (val: number) =>
    padT + ((maxS - val) / (maxS - minS || 1)) * plotH;

  // Area fill under Water curve
  if (trends.length > 1) {
    ctx.beginPath();
    trends.forEach((t, idx) => {
      const px = getX(idx);
      const py = getWaterY(t.waterM3);
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.lineTo(getX(trends.length - 1), padT + plotH);
    ctx.lineTo(getX(0), padT + plotH);
    ctx.closePath();
    ctx.fillStyle = 'rgba(8, 145, 178, 0.08)';
    ctx.fill();
  }

  // Spend line (dashed emerald)
  ctx.strokeStyle = '#059669';
  ctx.lineWidth = 2;
  ctx.setLineDash([5, 4]);
  ctx.beginPath();
  trends.forEach((t, idx) => {
    const px = getX(idx);
    const py = getSpendY(t.totalCost);
    if (idx === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.stroke();
  ctx.setLineDash([]);

  // Water line (solid cyan)
  ctx.strokeStyle = '#0891B2';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  trends.forEach((t, idx) => {
    const px = getX(idx);
    const py = getWaterY(t.waterM3);
    if (idx === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.stroke();

  // Data points + X-axis date ticks (sampled cleanly so labels never overlap)
  const step = Math.max(1, Math.ceil(trends.length / 10));
  trends.forEach((t, idx) => {
    const px = getX(idx);
    const pyW = getWaterY(t.waterM3);
    const pyS = getSpendY(t.totalCost);

    const isNegative = t.waterM3 < 0;
    const isSpike = t.waterWoWPct >= 45;

    ctx.fillStyle = isNegative ? '#DC2626' : isSpike ? '#D97706' : '#0891B2';
    ctx.beginPath();
    ctx.arc(px, pyW, isNegative || isSpike ? 4 : 2.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#059669';
    ctx.beginPath();
    ctx.arc(px, pyS, 2.5, 0, Math.PI * 2);
    ctx.fill();

    if (idx % step === 0 || idx === trends.length - 1) {
      ctx.fillStyle = '#475569';
      ctx.font = '9.5px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      const shortDate = t.date.slice(2); // YY-MM-DD
      ctx.fillText(shortDate, px, H - 24);
    }
  });
  ctx.textAlign = 'left';

  return canvas.toDataURL('image/png');
}

export function renderExecutiveCharts(
  data: ExecutiveReportData
): ExecutiveChartsBundle {
  return {
    spendShareChartUrl: renderSpendShareDonutChart(data),
    meterComparisonChartUrl: renderMeterComparisonBarChart(data),
    weeklyTrendChartUrl: renderWeeklyTrendLineChart(data),
  };
}
