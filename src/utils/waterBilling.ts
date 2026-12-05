import {
  MeterDefinition,
  WaterBillingCycleType,
  WaterBillingInvoice,
  WaterDailyReading,
  WaterInvoiceReadingItem,
  WaterWeeklyReading,
} from '../types';
import {
  TTA_WATER_METER_ID,
  WATER_BILLING_RATE_KSH,
} from '../data/meterCatalog';
import { getActiveMeterById, getActiveMetersCatalog } from './meterRegistry';

export const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export const SHORT_MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export function round2(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

export function normalizeWaterMeterId(meterId: string): string {
  if (meterId === 'w-camp6') return 'w-camp-6';
  return meterId;
}

export function getAllWaterMeters(): MeterDefinition[] {
  return getActiveMetersCatalog().filter(
    (m) => m.category === 'water_weekly' || m.category === 'water_daily_special'
  );
}

export function isBiMonthlyWaterMeter(meterId: string): boolean {
  return normalizeWaterMeterId(meterId) === TTA_WATER_METER_ID;
}

export function formatInvoiceDate(isoDate: string): string {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate;
  const [y, m, d] = isoDate.split('-').map((n) => parseInt(n, 10));
  return `${String(d).padStart(2, '0')} ${SHORT_MONTH_NAMES[m - 1] || m} ${y}`;
}

export interface MonthBounds {
  monthKey: string;
  year: number;
  monthIndex: number;
  monthLabel: string;
  daysInMonth: number;
  startDate: string;
  endDate: string;
  firstHalfStart: string;
  firstHalfEnd: string;
  secondHalfStart: string;
  secondHalfEnd: string;
}

export function getMonthDateBounds(monthKey: string): MonthBounds {
  const [yearStr, monthStr] = monthKey.split('-');
  const year = parseInt(yearStr, 10) || 2026;
  const monthNum = parseInt(monthStr, 10) || 1;
  const monthIndex = Math.max(0, Math.min(11, monthNum - 1));
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const ym = `${year}-${String(monthIndex + 1).padStart(2, '0')}`;

  return {
    monthKey: ym,
    year,
    monthIndex,
    monthLabel: `${MONTH_NAMES[monthIndex]} ${year}`,
    daysInMonth,
    startDate: `${ym}-01`,
    endDate: `${ym}-${String(daysInMonth).padStart(2, '0')}`,
    firstHalfStart: `${ym}-01`,
    firstHalfEnd: `${ym}-15`,
    secondHalfStart: `${ym}-16`,
    secondHalfEnd: `${ym}-${String(daysInMonth).padStart(2, '0')}`,
  };
}

export function getAvailableWaterBillingMonths(
  weeklyWater: WaterWeeklyReading[],
  dailyWater: WaterDailyReading[]
): { key: string; label: string }[] {
  const keys = new Set<string>();
  weeklyWater.forEach((r) => {
    if (r.date && r.date.length >= 7) keys.add(r.date.slice(0, 7));
  });
  dailyWater.forEach((r) => {
    if (r.date && r.date.length >= 7) keys.add(r.date.slice(0, 7));
  });

  // Ensure recent operational months are always selectable
  keys.add('2026-10');
  keys.add('2026-11');
  keys.add('2026-12');

  return Array.from(keys)
    .sort()
    .reverse()
    .map((key) => {
      const bounds = getMonthDateBounds(key);
      return { key, label: bounds.monthLabel };
    });
}

export interface PeriodResolutionResult {
  hasData: boolean;
  openingReading: number;
  closingReading: number;
  loggedConsumptionM3: number;
  readingsCount: number;
  actualStartDate: string;
  actualEndDate: string;
  lineItems: WaterInvoiceReadingItem[];
  sourceNote: string;
}

/**
 * Resolves opening reading, closing reading, and itemized reading rows
 * for a given water meter across [startDate, endDate].
 */
export function resolveReadingsForPeriod(
  meterId: string,
  startDate: string,
  endDate: string,
  weeklyWater: WaterWeeklyReading[],
  dailyWater: WaterDailyReading[]
): PeriodResolutionResult {
  const normalizedId = normalizeWaterMeterId(meterId);
  const meter = getActiveMeterById(normalizedId);

  if (!meter) {
    return {
      hasData: false,
      openingReading: 0,
      closingReading: 0,
      loggedConsumptionM3: 0,
      readingsCount: 0,
      actualStartDate: startDate,
      actualEndDate: endDate,
      lineItems: [],
      sourceNote: 'Meter not found in catalog.',
    };
  }

  if (meter.category === 'water_daily_special') {
    const allMeterDaily = dailyWater
      .filter((r) => normalizeWaterMeterId(r.meterId) === normalizedId)
      .sort((a, b) => a.date.localeCompare(b.date));

    const periodDaily = allMeterDaily.filter(
      (r) => r.date >= startDate && r.date <= endDate
    );

    if (periodDaily.length === 0) {
      // Carry forward latest known meter index before startDate if available
      const prior = [...allMeterDaily].reverse().find((r) => r.date < startDate);
      const carriedReading = prior
        ? round2(prior.endReading + (prior.nightConsumption || 0))
        : 0;
      return {
        hasData: false,
        openingReading: carriedReading,
        closingReading: carriedReading,
        loggedConsumptionM3: 0,
        readingsCount: 0,
        actualStartDate: startDate,
        actualEndDate: endDate,
        lineItems: [],
        sourceNote: prior
          ? `No daily readings logged between ${formatInvoiceDate(startDate)} and ${formatInvoiceDate(endDate)}. Carried last reading (${carriedReading} m³).`
          : 'No daily readings logged for this period.',
      };
    }

    const first = periodDaily[0];
    const last = periodDaily[periodDaily.length - 1];
    const openingReading = round2(first.startReading);

    // Physical closing reading includes the final day's night consumption,
    // which matches the next morning's startReading.
    const nextAfterLast = allMeterDaily.find((r) => r.date > last.date);
    const calculatedClosing = round2(
      last.endReading + (last.nightConsumption || 0)
    );
    const closingReading =
      nextAfterLast && Math.abs(nextAfterLast.startReading - calculatedClosing) <= 0.5
        ? round2(nextAfterLast.startReading)
        : calculatedClosing;

    const loggedConsumptionM3 = round2(
      periodDaily.reduce((acc, r) => acc + (r.totalConsumption || 0), 0)
    );
    const readingDelta = round2(Math.max(0, closingReading - openingReading));

    const lineItems: WaterInvoiceReadingItem[] = periodDaily.map((r) => ({
      date: r.date,
      label: r.displayDate || formatInvoiceDate(r.date),
      startReading: round2(r.startReading),
      endReading: round2(r.endReading + (r.nightConsumption || 0)),
      consumption: round2(r.totalConsumption),
    }));

    let sourceNote = `${periodDaily.length} daily reading${periodDaily.length === 1 ? '' : 's'} (${formatInvoiceDate(first.date)} – ${formatInvoiceDate(last.date)})`;
    if (Math.abs(readingDelta - loggedConsumptionM3) > 0.5) {
      sourceNote += ` · Note: Sum of daily 24h totals is ${loggedConsumptionM3.toFixed(2)} m³ vs meter index delta ${readingDelta.toFixed(2)} m³.`;
    }

    return {
      hasData: true,
      openingReading,
      closingReading,
      loggedConsumptionM3,
      readingsCount: periodDaily.length,
      actualStartDate: first.date,
      actualEndDate: last.date,
      lineItems,
      sourceNote,
    };
  }

  // Standard Weekly Water Meter
  const allMeterWeekly = weeklyWater
    .filter((r) => normalizeWaterMeterId(r.meterId) === normalizedId)
    .sort((a, b) => a.date.localeCompare(b.date));

  const periodWeekly = allMeterWeekly.filter(
    (r) => r.date >= startDate && r.date <= endDate
  );

  if (periodWeekly.length === 0) {
    const prior = [...allMeterWeekly].reverse().find((r) => r.date < startDate && r.endReading > 0);
    const carriedReading = prior ? round2(prior.endReading) : 0;
    return {
      hasData: false,
      openingReading: carriedReading,
      closingReading: carriedReading,
      loggedConsumptionM3: 0,
      readingsCount: 0,
      actualStartDate: startDate,
      actualEndDate: endDate,
      lineItems: [],
      sourceNote: prior
        ? `No weekly readings logged between ${formatInvoiceDate(startDate)} and ${formatInvoiceDate(endDate)}. Carried last index (${carriedReading} m³).`
        : 'No weekly readings logged for this period.',
    };
  }

  const first = periodWeekly[0];
  const last = periodWeekly[periodWeekly.length - 1];

  // Handle historical rollover/missing-cell placeholders where previousReading or endReading is 0
  let openingReading = round2(first.previousReading);
  if (openingReading === 0 && first.isRollover) {
    const priorNonZero = [...allMeterWeekly]
      .reverse()
      .find((r) => r.date < first.date && r.endReading > 0);
    if (priorNonZero) {
      openingReading = round2(priorNonZero.endReading);
    }
  }

  let closingReading = round2(last.endReading);
  if (closingReading === 0 && last.isRollover) {
    const nextNonZero = allMeterWeekly.find(
      (r) => r.date > last.date && r.previousReading > 0
    );
    const lastValidInPeriod = [...periodWeekly]
      .reverse()
      .find((r) => r.endReading > 0);
    if (nextNonZero) {
      closingReading = round2(nextNonZero.previousReading);
    } else if (lastValidInPeriod) {
      closingReading = round2(lastValidInPeriod.endReading);
    }
  }

  const loggedConsumptionM3 = round2(
    periodWeekly.reduce((acc, r) => acc + (r.consumption || 0), 0)
  );
  const readingDelta = round2(Math.max(0, closingReading - openingReading));

  const lineItems: WaterInvoiceReadingItem[] = periodWeekly.map((r) => ({
    date: r.date,
    label:
      r.startDate && r.endDate
        ? `${r.startDate} – ${r.endDate}`
        : formatInvoiceDate(r.date),
    startReading: round2(r.previousReading),
    endReading: round2(r.endReading),
    consumption: round2(r.consumption),
  }));

  let sourceNote = `${periodWeekly.length} weekly log${periodWeekly.length === 1 ? '' : 's'} (${first.startDate || formatInvoiceDate(first.date)} – ${last.endDate || formatInvoiceDate(last.date)})`;
  if (Math.abs(readingDelta - loggedConsumptionM3) > 0.5) {
    sourceNote += ` · Period log sum: ${loggedConsumptionM3.toFixed(2)} m³ (adjusted for missing/rollover log entry).`;
  }

  return {
    hasData: true,
    openingReading,
    closingReading,
    loggedConsumptionM3,
    readingsCount: periodWeekly.length,
    actualStartDate: first.date,
    actualEndDate: last.date,
    lineItems,
    sourceNote,
  };
}

export function buildInvoiceNumber(
  meterId: string,
  startDate: string,
  cycleType: WaterBillingCycleType
): string {
  const ym = (startDate || new Date().toISOString().slice(0, 10))
    .slice(0, 7)
    .replace('-', '');
  const slug = normalizeWaterMeterId(meterId)
    .replace(/^wd?-/, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8);
  const suffix =
    cycleType === 'bimonthly_first_half'
      ? 'H1'
      : cycleType === 'bimonthly_second_half'
        ? 'H2'
        : cycleType === 'custom'
          ? `C${(startDate || '').slice(8, 10) || '01'}`
          : 'EOM';
  return `INV-GPF-${ym}-${slug}-${suffix}`;
}

export function buildWaterInvoice(params: {
  meterId: string;
  cycleType: WaterBillingCycleType;
  cycleLabel: string;
  startDate: string;
  endDate: string;
  openingReading: number;
  closingReading: number;
  ratePerM3Ksh?: number;
  readingsCount?: number;
  loggedConsumptionM3?: number;
  sourceNote?: string;
  lineItems?: WaterInvoiceReadingItem[];
  issueDate?: string;
}): WaterBillingInvoice {
  const normalizedId = normalizeWaterMeterId(params.meterId);
  const meter = getActiveMeterById(normalizedId);
  const rate =
    params.ratePerM3Ksh !== undefined && !Number.isNaN(params.ratePerM3Ksh)
      ? params.ratePerM3Ksh
      : WATER_BILLING_RATE_KSH;

  const opening = round2(Number(params.openingReading) || 0);
  const closing = round2(Number(params.closingReading) || 0);
  const consumptionM3 = round2(Math.max(0, closing - opening));
  const totalAmountKsh = round2(consumptionM3 * rate);
  const issueDate =
    params.issueDate || new Date().toISOString().slice(0, 10);

  return {
    invoiceNumber: buildInvoiceNumber(
      normalizedId,
      params.startDate,
      params.cycleType
    ),
    issueDate,
    meterId: normalizedId,
    meterName: meter?.name || normalizedId,
    stationLocation: meter?.location || 'Gathoni Park Farm Station',
    cycleType: params.cycleType,
    cycleLabel: params.cycleLabel,
    startDate: params.startDate,
    endDate: params.endDate,
    openingReading: opening,
    closingReading: closing,
    consumptionM3,
    ratePerM3Ksh: rate,
    totalAmountKsh,
    readingsCount: params.readingsCount ?? 0,
    loggedConsumptionM3: params.loggedConsumptionM3,
    sourceNote: params.sourceNote,
    lineItems: params.lineItems,
  };
}

export type TtaCycleFilter = 'both' | 'first_half' | 'second_half';

/**
 * Generates automated End-of-Month invoices across all 8 water meters:
 * - Standard meters default to Full-Month billing cycle (1st to End of Month)
 * - TTA Water Meter defaults to Bi-Monthly (1st–15th and 16th–End of Month)
 */
export function generateEndOfMonthInvoices(
  monthKey: string,
  weeklyWater: WaterWeeklyReading[],
  dailyWater: WaterDailyReading[],
  ratePerM3Ksh: number = WATER_BILLING_RATE_KSH,
  ttaFilter: TtaCycleFilter = 'both'
): WaterBillingInvoice[] {
  const bounds = getMonthDateBounds(monthKey);
  const waterMeters = getAllWaterMeters();
  const invoices: WaterBillingInvoice[] = [];

  for (const meter of waterMeters) {
    if (isBiMonthlyWaterMeter(meter.id)) {
      if (ttaFilter === 'both' || ttaFilter === 'first_half') {
        const res1 = resolveReadingsForPeriod(
          meter.id,
          bounds.firstHalfStart,
          bounds.firstHalfEnd,
          weeklyWater,
          dailyWater
        );
        invoices.push(
          buildWaterInvoice({
            meterId: meter.id,
            cycleType: 'bimonthly_first_half',
            cycleLabel: `Bi-Monthly Cycle 1 (1st–15th ${SHORT_MONTH_NAMES[bounds.monthIndex]})`,
            startDate: bounds.firstHalfStart,
            endDate: bounds.firstHalfEnd,
            openingReading: res1.openingReading,
            closingReading: res1.closingReading,
            ratePerM3Ksh,
            readingsCount: res1.readingsCount,
            loggedConsumptionM3: res1.loggedConsumptionM3,
            sourceNote: res1.sourceNote,
            lineItems: res1.lineItems,
          })
        );
      }

      if (ttaFilter === 'both' || ttaFilter === 'second_half') {
        const res2 = resolveReadingsForPeriod(
          meter.id,
          bounds.secondHalfStart,
          bounds.secondHalfEnd,
          weeklyWater,
          dailyWater
        );
        invoices.push(
          buildWaterInvoice({
            meterId: meter.id,
            cycleType: 'bimonthly_second_half',
            cycleLabel: `Bi-Monthly Cycle 2 (16th–${bounds.daysInMonth}th ${SHORT_MONTH_NAMES[bounds.monthIndex]})`,
            startDate: bounds.secondHalfStart,
            endDate: bounds.secondHalfEnd,
            openingReading: res2.openingReading,
            closingReading: res2.closingReading,
            ratePerM3Ksh,
            readingsCount: res2.readingsCount,
            loggedConsumptionM3: res2.loggedConsumptionM3,
            sourceNote: res2.sourceNote,
            lineItems: res2.lineItems,
          })
        );
      }
    } else {
      const res = resolveReadingsForPeriod(
        meter.id,
        bounds.startDate,
        bounds.endDate,
        weeklyWater,
        dailyWater
      );
      invoices.push(
        buildWaterInvoice({
          meterId: meter.id,
          cycleType: 'monthly',
          cycleLabel: `Full Month (${bounds.monthLabel})`,
          startDate: bounds.startDate,
          endDate: bounds.endDate,
          openingReading: res.openingReading,
          closingReading: res.closingReading,
          ratePerM3Ksh,
          readingsCount: res.readingsCount,
          loggedConsumptionM3: res.loggedConsumptionM3,
          sourceNote: res.sourceNote,
          lineItems: res.lineItems,
        })
      );
    }
  }

  return invoices;
}
