import * as XLSX from 'xlsx';
import {
  WaterWeeklyReading,
  WaterDailyReading,
  ElectricityPostpaidReading,
  ElectricityPrepaidToken,
} from '../types';
import { DEFAULT_WATER_RATE_PER_M3 } from '../data/meterCatalog';
import {
  buildMeterTableGroups,
  DEFAULT_SHEETS_CONFIG,
  PER_METER_HEADERS,
  recordToPerMeterRowValues,
} from './googleSheetsSync';

function makeUniqueExcelSheetName(raw: string, usedNames: Set<string>): string {
  // Excel sheet names cannot contain : \ / ? * [ ] and max length is 31 chars
  const cleaned = raw
    .replace(/[:\\/?*\[\]]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
  const base = (cleaned || 'Meter').slice(0, 31).trim();
  if (!usedNames.has(base.toLowerCase())) {
    usedNames.add(base.toLowerCase());
    return base;
  }
  let counter = 2;
  while (true) {
    const suffix = ` (${counter})`;
    const candidate = `${base.slice(0, 31 - suffix.length)}${suffix}`;
    if (!usedNames.has(candidate.toLowerCase())) {
      usedNames.add(candidate.toLowerCase());
      return candidate;
    }
    counter++;
  }
}

export function exportComprehensiveUtilityWorkbook(
  weeklyWater: WaterWeeklyReading[],
  dailyWater: WaterDailyReading[],
  postpaidPower: ElectricityPostpaidReading[],
  prepaidTokens: ElectricityPrepaidToken[]
) {
  const wb = XLSX.utils.book_new();
  const usedSheetNames = new Set<string>(['executive summary']);

  const groups = buildMeterTableGroups(
    weeklyWater,
    dailyWater,
    postpaidPower,
    prepaidTokens,
    { ...DEFAULT_SHEETS_CONFIG, includeEmptyMeters: false },
    false
  );

  // --- Sheet 1: Executive Summary + Per-Meter Directory ---
  const totalWeeklyWater = weeklyWater.reduce((sum, r) => sum + r.consumption, 0);
  const totalDailyWater = dailyWater.reduce((sum, r) => sum + r.totalConsumption, 0);
  const grandTotalWaterM3 = totalWeeklyWater + totalDailyWater;
  const estimatedWaterBillKsh = grandTotalWaterM3 * DEFAULT_WATER_RATE_PER_M3;

  const totalPostpaidKwh = postpaidPower.reduce((sum, r) => sum + r.consumption, 0);
  const totalPostpaidKsh = postpaidPower.reduce((sum, r) => sum + r.billAmountKsh, 0);

  const totalPrepaidKwh = prepaidTokens.reduce((sum, r) => sum + r.tokenUnitsKwh, 0);
  const totalPrepaidKsh = prepaidTokens.reduce((sum, r) => sum + r.grossAmountKsh, 0);
  const grandTotalPowerKwh = totalPostpaidKwh + totalPrepaidKwh;
  const grandTotalPowerKsh = totalPostpaidKsh + totalPrepaidKsh;

  const meterSheetNames = groups.map((g) =>
    makeUniqueExcelSheetName(g.tabTitle, usedSheetNames)
  );

  const summaryData: (string | number)[][] = [
    ['GATHONI PARK FARM — UTILITY & SERVICE CHARGE REPORT'],
    ['Generated On', new Date().toISOString().slice(0, 10)],
    ['Organization', 'Dedicated Worksheet Table Per Meter'],
    [''],
    ['CATEGORY SUMMARY', 'CONSUMPTION UNITS', 'ESTIMATED / BILLED COST (KSh)', 'NOTES'],
    [
      'Weekly Water Supply',
      `${totalWeeklyWater.toFixed(2)} m³`,
      Number((totalWeeklyWater * DEFAULT_WATER_RATE_PER_M3).toFixed(2)),
      'Monday weekly schedule',
    ],
    [
      'Special Daily Water (TTA & WRA)',
      `${totalDailyWater.toFixed(2)} m³`,
      Number((totalDailyWater * DEFAULT_WATER_RATE_PER_M3).toFixed(2)),
      'Continuous river weir & statutory intake',
    ],
    [
      'Total Water Service',
      `${grandTotalWaterM3.toFixed(2)} m³`,
      Number(estimatedWaterBillKsh.toFixed(2)),
      `Tariff baseline @ KSh ${DEFAULT_WATER_RATE_PER_M3}/m³`,
    ],
    [''],
    [
      'Postpaid KPLC Electricity',
      `${totalPostpaidKwh.toFixed(2)} kWh`,
      Number(totalPostpaidKsh.toFixed(2)),
      'Boreholes & Substation',
    ],
    [
      'Prepaid KPLC Tokens',
      `${totalPrepaidKwh.toFixed(2)} kWh`,
      Number(totalPrepaidKsh.toFixed(2)),
      'Offices, grounds & staff quarters',
    ],
    [
      'Total Electricity Service',
      `${grandTotalPowerKwh.toFixed(2)} kWh`,
      Number(grandTotalPowerKsh.toFixed(2)),
      `Avg blended rate @ KSh ${(grandTotalPowerKsh / (grandTotalPowerKwh || 1)).toFixed(2)}/kWh`,
    ],
    [''],
    [
      'COMBINED UTILITY EXPENDITURE',
      '—',
      Number((estimatedWaterBillKsh + grandTotalPowerKsh).toFixed(2)),
      'Gathoni Park Farm Operational Total',
    ],
    [''],
    ['INDIVIDUAL METER TABLES BREAKDOWN'],
    [
      'Meter Name',
      'Meter No.',
      'Location',
      'Readings Count',
      'Total Consumption',
      'Unit',
      'Est / Billed Cost (KSh)',
      'Latest Date',
      'Worksheet Tab',
    ],
    ...groups.map((g, idx) => [
      g.meter.name,
      g.meter.meterNumber || '—',
      g.meter.location,
      g.records.length,
      g.totalConsumption,
      g.meter.unit,
      g.totalCostKsh,
      g.latestDate,
      meterSheetNames[idx],
    ]),
  ];

  const wsSummary = XLSX.utils.aoa_to_sheet(summaryData);
  wsSummary['!cols'] = [
    { wch: 36 },
    { wch: 22 },
    { wch: 34 },
    { wch: 16 },
    { wch: 20 },
    { wch: 10 },
    { wch: 24 },
    { wch: 16 },
    { wch: 32 },
  ];
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Executive Summary');

  // --- Dedicated Worksheet Table Per Meter ---
  groups.forEach((group, idx) => {
    const sheetName = meterSheetNames[idx];
    const headers = PER_METER_HEADERS[group.category];
    const rows = group.records.map((rec) =>
      recordToPerMeterRowValues(group.category, rec)
    );

    const aoa: (string | number)[][] = [
      [
        `GATHONI PARK FARM — ${group.meter.name.toUpperCase()}`,
        '',
        'Meter No:',
        group.meter.meterNumber || '—',
        'Location:',
        group.meter.location,
      ],
      [
        'Total Readings:',
        group.records.length,
        `Total (${group.meter.unit}):`,
        group.totalConsumption,
        'Est / Billed Cost (KSh):',
        group.totalCostKsh,
        'Latest Date:',
        group.latestDate,
      ],
      [''],
      headers,
      ...rows,
    ];

    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = headers.map((h) => ({
      wch: Math.max(15, Math.min(34, h.length + 6)),
    }));
    XLSX.utils.book_append_sheet(wb, ws, sheetName);
  });

  const dateStr = new Date().toISOString().slice(0, 10);
  const filename = `Gathoni_Park_Farm_Utility_Report_${dateStr}.xlsx`;
  XLSX.writeFile(wb, filename);
}
