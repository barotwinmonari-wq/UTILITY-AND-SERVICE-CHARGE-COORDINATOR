import {
  WaterWeeklyReading,
  WaterDailyReading,
  ElectricityPostpaidReading,
  ElectricityPrepaidToken,
  GoogleSheetsConfig,
  SyncLogEntry,
  PendingSyncItem,
  MeterCategory,
  MeterDefinition,
  SpreadsheetSyncLayout,
  SharedWorkspaceLinkState,
} from '../types';
import { METERS_CATALOG, DEFAULT_WATER_RATE_PER_M3 } from '../data/meterCatalog';
import { getActiveMetersCatalog } from './meterRegistry';

export const DEFAULT_SUMMARY_SHEET_NAME = 'Overview Summary';

export const CURRENT_SHEETS_CONFIG_VERSION = 2;

// Exact sheet tab name matching each of the 18 meters in the catalog
export const DEFAULT_METER_TAB_TITLES: Record<string, string> = {
  'w-naiposha-kanjo': 'Naiposha Kanjo Meter',
  'w-naiposha-internal': 'Naiposha Kanjo Internal Meter',
  'w-tea-pods': 'Tea Pods Meter',
  'w-browns': 'Browns Water Meter',
  'w-project-pamoja': 'Project Pamoja Water Meter',
  'w-camp-6': 'Camp 6 Water Meter',
  'wd-tta': 'TTA Water Meter',
  'wd-wra': 'WRA - WRMA Water Meter',
  'ep-naiposha': 'Naiposha Electricity Meter',
  'ep-bh1-browns': 'Borehole 1 Browns Electricity Meter',
  'ep-camp6-bh2': 'Camp Six Borehole 2 Electricity Meter',
  'et-naiposha': 'NAIPOSHA',
  'et-naishola-grounds': 'NAISHOLA GROUNDS',
  'et-camp2-jacks': '(CAMP 2) JACKS SIDE',
  'et-gpf-office': 'GPF OFFICE AND KITCHEN',
  'et-gathoni-house': 'GATHONI HOUSE UPSTAIRS 2ND HSE',
  'et-camp1-mbiriri': 'CAMP 1 MBIRIRI & NICHOLAS SIDE & WASHROOM TANK',
  'et-camp2b-simos': '(CAMP 2 B) SIMOS HOUSE',
};

export const DEFAULT_SHEETS_CONFIG: GoogleSheetsConfig = {
  configVersion: CURRENT_SHEETS_CONFIG_VERSION,
  spreadsheetId: '',
  spreadsheetUrl: '',
  spreadsheetTitle: '',
  autoSyncEnabled: true,
  syncLayout: 'per_meter_tabs',
  summarySheetName: DEFAULT_SUMMARY_SHEET_NAME,
  includeEmptyMeters: true,
  worksheets: {
    water_weekly: 'Weekly Water',
    water_daily_special: 'Special Daily Water',
    electricity_postpaid: 'Postpaid Electricity',
    electricity_prepaid: 'Prepaid Electricity',
  },
  meterWorksheets: { ...DEFAULT_METER_TAB_TITLES },
  lastSyncStatus: 'idle',
};

// Column Headers for Consolidated Category Tabs (legacy / category_tabs mode)
export const HEADERS_MAPPING = {
  water_weekly: [
    'Record ID',
    'Start Date',
    'End Date',
    'Meter ID',
    'Meter Name',
    'Location',
    'Start Reading (m³)',
    'End Reading (m³)',
    'Weekly Consumption (m³)',
    'Est Cost (KSh)',
    'Meter Rollover',
    'Audit Photo',
    'Notes',
    'Last Synchronized',
  ],
  water_daily_special: [
    'Record ID',
    'Date',
    'ISO Date',
    'Meter ID',
    'Meter Name',
    'Start Time',
    'End Time',
    'Start Reading',
    'End Reading',
    'Day Consumption',
    'Night Consumption',
    '24hrs Total',
    'Running Total',
    'Morning Photo',
    'Evening Photo',
    'Notes',
    'Last Synchronized',
  ],
  electricity_postpaid: [
    'Record ID',
    'Reading Date',
    'Meter ID',
    'Meter Name',
    'KPLC Meter No',
    'Location',
    'Previous Reading (kWh)',
    'End Reading (kWh)',
    'Consumption (kWh)',
    'Tariff Rate (KSh/kWh)',
    'Bill Amount (KSh)',
    'Meter Rollover',
    'Meter Photo',
    'Notes',
    'Last Synchronized',
  ],
  electricity_prepaid: [
    'Record ID',
    'Purchase Date',
    'Meter ID',
    'Meter Name',
    'KPLC Meter No',
    'Token Number',
    'Token Units (kWh)',
    'Gross Amount Paid (KSh)',
    'Net Token Amount (KSh)',
    'Effective Rate (KSh/kWh)',
    'Receipt Attached',
    'Notes',
    'Last Synchronized',
  ],
};

// Dedicated Per-Meter Table Headers (clean, meter-specific schemas)
export const PER_METER_HEADERS: Record<MeterCategory, string[]> = {
  water_weekly: [
    'Record ID',
    'Start Date',
    'End Date',
    'ISO Date',
    'Start Reading (m³)',
    'End Reading (m³)',
    'Consumption (m³)',
    'Est Cost (KSh)',
    'Rollover',
    'Audit Photo',
    'Notes',
    'Last Synchronized',
  ],
  water_daily_special: [
    'Record ID',
    'Date',
    'ISO Date',
    'Start Time',
    'End Time',
    'Start Reading (m³)',
    'End Reading (m³)',
    'Day Consumption (m³)',
    'Night Consumption (m³)',
    '24hrs Total (m³)',
    'Running Total (m³)',
    'Morning Photo',
    'Evening Photo',
    'Notes',
    'Last Synchronized',
  ],
  electricity_postpaid: [
    'Record ID',
    'Reading Date',
    'Previous Reading (kWh)',
    'End Reading (kWh)',
    'Consumption (kWh)',
    'Tariff Rate (KSh/kWh)',
    'Bill Amount (KSh)',
    'Rollover',
    'Meter Photo',
    'Notes',
    'Last Synchronized',
  ],
  electricity_prepaid: [
    'Record ID',
    'Purchase Date',
    'Token Number',
    'Token Units (kWh)',
    'Gross Amount Paid (KSh)',
    'Net Token Amount (KSh)',
    'Effective Rate (KSh/kWh)',
    'Receipt Attached',
    'Notes',
    'Last Synchronized',
  ],
};

export const OVERVIEW_SUMMARY_HEADERS = [
  'Meter ID',
  'Meter Name',
  'Category',
  'Meter No.',
  'Location',
  'Unit',
  'Schedule',
  'Readings Count',
  'Total Consumption',
  'Total Est / Billed Cost (KSh)',
  'Latest Reading Date',
  'Target Table / Tab',
];

const CATEGORY_LABELS: Record<MeterCategory, string> = {
  water_weekly: 'Weekly Water',
  water_daily_special: 'Daily Water (TTA/WRA)',
  electricity_postpaid: 'Postpaid Electricity',
  electricity_prepaid: 'Prepaid Electricity',
};

// Normalize known meter ID aliases (e.g. legacy seed id 'w-camp6' -> 'w-camp-6')
export function resolveMeterId(meterId: string): string {
  if (meterId === 'w-camp6') return 'w-camp-6';
  return meterId;
}

export function sanitizeSheetTabTitle(raw: string, fallback = 'Meter Table'): string {
  const cleaned = raw
    .replace(/[\[\]\*\?\/\\:]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  return cleaned || fallback;
}

export function getMeterDefinition(
  meterId: string,
  fallbackCategory: MeterCategory = 'water_weekly'
): MeterDefinition {
  const canonicalId = resolveMeterId(meterId);
  const found =
    getActiveMetersCatalog().find((m) => m.id === canonicalId) ||
    METERS_CATALOG.find((m) => m.id === canonicalId);
  if (found) return found;
  return {
    id: canonicalId,
    name: canonicalId,
    category: fallbackCategory,
    location: 'Gathoni Park Farm',
    unit: fallbackCategory.startsWith('water') ? 'm³' : 'kWh',
    schedule:
      fallbackCategory === 'water_daily_special'
        ? 'Daily (Day/Night)'
        : fallbackCategory === 'electricity_prepaid'
        ? 'On Token Purchase'
        : 'Monday Weekly',
  };
}

export function getMeterTabTitle(
  meterId: string,
  config: GoogleSheetsConfig,
  fallbackCategory: MeterCategory = 'water_weekly'
): string {
  const canonicalId = resolveMeterId(meterId);
  const custom = config.meterWorksheets?.[canonicalId]?.trim();
  if (custom) return sanitizeSheetTabTitle(custom);
  if (DEFAULT_METER_TAB_TITLES[canonicalId]) {
    return DEFAULT_METER_TAB_TITLES[canonicalId];
  }
  const meter = getMeterDefinition(canonicalId, fallbackCategory);
  return sanitizeSheetTabTitle(meter.name || canonicalId);
}

export function getTargetTabForRecord(
  category: MeterCategory,
  record: { meterId?: string },
  config: GoogleSheetsConfig
): string {
  const layout: SpreadsheetSyncLayout = config.syncLayout || 'per_meter_tabs';
  if (layout === 'per_meter_tabs' && record?.meterId) {
    return getMeterTabTitle(record.meterId, config, category);
  }
  return config.worksheets[category] || 'Sheet1';
}

function buildA1Range(sheetTitle: string, a1: string): string {
  const escaped = sheetTitle.replace(/'/g, "''");
  return `'${escaped}'!${a1}`;
}

function colIndexToLetter(count: number): string {
  let n = count;
  let result = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    result = String.fromCharCode(65 + rem) + result;
    n = Math.floor((n - 1) / 26);
  }
  return result || 'A';
}

// Helper: Extract Spreadsheet ID from standard URL or raw ID
export function parseSpreadsheetId(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';
  const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (match && match[1]) {
    return match[1];
  }
  return trimmed;
}

// Config Persistence (localStorage)
const CONFIG_KEY = 'gpf_google_sheets_config_v1';
const LOGS_KEY = 'gpf_google_sheets_sync_logs_v1';
const QUEUE_KEY = 'gpf_google_sheets_pending_queue_v1';

export function getSheetsConfig(): GoogleSheetsConfig {
  if (typeof window === 'undefined') return DEFAULT_SHEETS_CONFIG;
  const raw = localStorage.getItem(CONFIG_KEY);
  if (!raw) return DEFAULT_SHEETS_CONFIG;
  try {
    const parsed = JSON.parse(raw);
    const isLegacyVersion =
      !parsed.configVersion || parsed.configVersion < CURRENT_SHEETS_CONFIG_VERSION;

    const migrated: GoogleSheetsConfig = {
      ...DEFAULT_SHEETS_CONFIG,
      ...parsed,
      configVersion: CURRENT_SHEETS_CONFIG_VERSION,
      worksheets: {
        ...DEFAULT_SHEETS_CONFIG.worksheets,
        ...(parsed.worksheets || {}),
      },
      meterWorksheets: isLegacyVersion
        ? { ...DEFAULT_METER_TAB_TITLES }
        : {
            ...DEFAULT_METER_TAB_TITLES,
            ...(parsed.meterWorksheets || {}),
          },
      syncLayout: parsed.syncLayout || 'per_meter_tabs',
      summarySheetName: parsed.summarySheetName || DEFAULT_SUMMARY_SHEET_NAME,
      includeEmptyMeters: isLegacyVersion
        ? true
        : parsed.includeEmptyMeters ?? true,
    };

    if (isLegacyVersion) {
      localStorage.setItem(CONFIG_KEY, JSON.stringify(migrated));
    }

    return migrated;
  } catch {
    return DEFAULT_SHEETS_CONFIG;
  }
}

export function saveSheetsConfig(config: GoogleSheetsConfig): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(
    CONFIG_KEY,
    JSON.stringify({
      ...config,
      configVersion: CURRENT_SHEETS_CONFIG_VERSION,
    })
  );
}

export function applySharedWorkspaceConfigToLocal(
  shared: SharedWorkspaceLinkState
): GoogleSheetsConfig {
  const current = getSheetsConfig();
  const next: GoogleSheetsConfig = {
    ...current,
    configVersion: CURRENT_SHEETS_CONFIG_VERSION,
    spreadsheetId: shared.spreadsheetId || '',
    spreadsheetUrl: shared.spreadsheetUrl || '',
    spreadsheetTitle: shared.spreadsheetTitle || '',
    autoSyncEnabled: shared.autoSyncEnabled ?? true,
    syncLayout: shared.syncLayout || 'per_meter_tabs',
    summarySheetName: shared.summarySheetName || DEFAULT_SUMMARY_SHEET_NAME,
    includeEmptyMeters: shared.includeEmptyMeters ?? true,
    worksheets: {
      ...DEFAULT_SHEETS_CONFIG.worksheets,
      ...(shared.worksheets || {}),
    },
    meterWorksheets: {
      ...DEFAULT_METER_TAB_TITLES,
      ...(shared.meterWorksheets || {}),
    },
    appsScriptBridgeUrl: shared.appsScriptBridgeUrl || '',
  };
  saveSheetsConfig(next);
  return next;
}

export function getSyncLogs(): SyncLogEntry[] {
  if (typeof window === 'undefined') return [];
  const raw = localStorage.getItem(LOGS_KEY);
  if (!raw) return [];
  try {
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

export function addSyncLog(entry: Omit<SyncLogEntry, 'id' | 'timestamp'>): SyncLogEntry {
  const logs = getSyncLogs();
  const newLog: SyncLogEntry = {
    ...entry,
    id: `log-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
    timestamp: Date.now(),
  };
  const updated = [newLog, ...logs].slice(0, 100);
  if (typeof window !== 'undefined') {
    localStorage.setItem(LOGS_KEY, JSON.stringify(updated));
  }
  return newLog;
}

export function clearSyncLogs(): void {
  if (typeof window !== 'undefined') {
    localStorage.removeItem(LOGS_KEY);
  }
}

export function getPendingQueue(): PendingSyncItem[] {
  if (typeof window === 'undefined') return [];
  const raw = localStorage.getItem(QUEUE_KEY);
  if (!raw) return [];
  try {
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

export function enqueuePendingSync(
  category: MeterCategory,
  action: 'upsert' | 'delete',
  record: any
): void {
  const queue = getPendingQueue();
  const existingIdx = queue.findIndex(
    (item) => item.category === category && item.record.id === record.id
  );
  const newItem: PendingSyncItem = {
    id: `queue-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
    category,
    action,
    record,
    queuedAt: Date.now(),
    attempts: existingIdx >= 0 ? queue[existingIdx].attempts + 1 : 1,
  };
  if (existingIdx >= 0) {
    queue[existingIdx] = newItem;
  } else {
    queue.push(newItem);
  }
  if (typeof window !== 'undefined') {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
  }
}

export function removePendingSync(id: string): void {
  const queue = getPendingQueue().filter((item) => item.id !== id);
  if (typeof window !== 'undefined') {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
  }
}

export function clearPendingQueue(): void {
  if (typeof window !== 'undefined') {
    localStorage.removeItem(QUEUE_KEY);
  }
}

// ---------------- Meter Grouping & Summary Helpers ----------------

export interface MeterTableGroup {
  meter: MeterDefinition;
  category: MeterCategory;
  tabTitle: string;
  records: any[];
  totalConsumption: number;
  totalCostKsh: number;
  latestDate: string;
}

function getRecordSortKey(record: any): string {
  return String(record?.date || '');
}

export function buildMeterTableGroups(
  weeklyWater: WaterWeeklyReading[],
  dailyWater: WaterDailyReading[],
  postpaidPower: ElectricityPostpaidReading[],
  prepaidTokens: ElectricityPrepaidToken[],
  config: GoogleSheetsConfig,
  includeEmpty = Boolean(config.includeEmptyMeters)
): MeterTableGroup[] {
  const bucketMap = new Map<
    string,
    { category: MeterCategory; records: any[] }
  >();

  const pushToBucket = (category: MeterCategory, rec: any) => {
    const canonicalId = resolveMeterId(rec.meterId);
    const existing = bucketMap.get(canonicalId);
    if (existing) {
      existing.records.push(rec);
    } else {
      bucketMap.set(canonicalId, { category, records: [rec] });
    }
  };

  weeklyWater.forEach((r) => pushToBucket('water_weekly', r));
  dailyWater.forEach((r) => pushToBucket('water_daily_special', r));
  postpaidPower.forEach((r) => pushToBucket('electricity_postpaid', r));
  prepaidTokens.forEach((r) => pushToBucket('electricity_prepaid', r));

  // Preserve active catalog order first, then any custom meters found in data
  const orderedIds: string[] = getActiveMetersCatalog().map((m) => m.id);
  for (const key of bucketMap.keys()) {
    if (!orderedIds.includes(key)) {
      orderedIds.push(key);
    }
  }

  const usedTitles = new Set<string>();
  const ensureUniqueTitle = (rawTitle: string, meterId: string): string => {
    let candidate = sanitizeSheetTabTitle(rawTitle, meterId);
    if (!usedTitles.has(candidate.toLowerCase())) {
      usedTitles.add(candidate.toLowerCase());
      return candidate;
    }
    const suffix = ` (${meterId.slice(0, 8)})`;
    candidate = sanitizeSheetTabTitle(`${candidate.slice(0, 80 - suffix.length)}${suffix}`);
    usedTitles.add(candidate.toLowerCase());
    return candidate;
  };

  const groups: MeterTableGroup[] = [];

  for (const id of orderedIds) {
    const bucket = bucketMap.get(id);
    const records = bucket?.records ? [...bucket.records] : [];
    if (!includeEmpty && records.length === 0) continue;

    const meter = getMeterDefinition(id, bucket?.category || 'water_weekly');
    const category = bucket?.category || meter.category;

    // Sort chronologically (oldest -> newest) so meter tables read cleanly and new entries append at bottom
    records.sort((a, b) => {
      const cmp = getRecordSortKey(a).localeCompare(getRecordSortKey(b));
      if (cmp !== 0) return cmp;
      return (a.createdAt || 0) - (b.createdAt || 0);
    });

    let totalConsumption = 0;
    let totalCostKsh = 0;
    if (category === 'water_weekly') {
      for (const r of records as WaterWeeklyReading[]) {
        totalConsumption += Number(r.consumption) || 0;
      }
      totalCostKsh = totalConsumption * DEFAULT_WATER_RATE_PER_M3;
    } else if (category === 'water_daily_special') {
      for (const r of records as WaterDailyReading[]) {
        totalConsumption += Number(r.totalConsumption) || 0;
      }
      totalCostKsh = totalConsumption * DEFAULT_WATER_RATE_PER_M3;
    } else if (category === 'electricity_postpaid') {
      for (const r of records as ElectricityPostpaidReading[]) {
        totalConsumption += Number(r.consumption) || 0;
        totalCostKsh += Number(r.billAmountKsh) || 0;
      }
    } else if (category === 'electricity_prepaid') {
      for (const r of records as ElectricityPrepaidToken[]) {
        totalConsumption += Number(r.tokenUnitsKwh) || 0;
        totalCostKsh += Number(r.grossAmountKsh) || 0;
      }
    }

    const latestDate =
      records.length > 0 ? String(records[records.length - 1].date || '') : '—';

    const rawTitle = getMeterTabTitle(id, config, category);
    const tabTitle = ensureUniqueTitle(rawTitle, id);

    groups.push({
      meter,
      category,
      tabTitle,
      records,
      totalConsumption: Number(totalConsumption.toFixed(2)),
      totalCostKsh: Number(totalCostKsh.toFixed(2)),
      latestDate,
    });
  }

  return groups;
}

// ---------------- Google Sheets API Calls & Quota-Protected Batching ----------------

export interface SheetTabProperty {
  sheetId: number;
  title: string;
  rowCount: number;
  columnCount: number;
}

export interface SpreadsheetMetadata {
  title: string;
  sheetTabs: string[];
  sheets: SheetTabProperty[];
}

/**
 * Robust fetch with exponential backoff on HTTP 429 (rate limit) or HTTP 503 (service unavailable)
 */
export async function fetchWithBackoff(
  url: string,
  options: RequestInit,
  maxRetries: number = 4,
  initialDelayMs: number = 1500
): Promise<Response> {
  let attempt = 0;
  while (true) {
    try {
      const response = await fetch(url, options);
      if (response.status === 429 || response.status === 503) {
        if (attempt < maxRetries) {
          attempt++;
          const delay =
            initialDelayMs * Math.pow(2, attempt - 1) + Math.random() * 500;
          console.warn(
            `[Google Sheets API] Rate limit hit (HTTP ${response.status}). Backing off for ${Math.round(
              delay
            )}ms before retry ${attempt}/${maxRetries}...`
          );
          await new Promise((resolve) => setTimeout(resolve, delay));
          continue;
        }
      }
      return response;
    } catch (err: any) {
      if (attempt < maxRetries) {
        attempt++;
        const delay =
          initialDelayMs * Math.pow(2, attempt - 1) + Math.random() * 500;
        console.warn(
          `[Google Sheets API] Network error: ${err.message}. Retrying in ${Math.round(
            delay
          )}ms (${attempt}/${maxRetries})...`
        );
        await new Promise((resolve) => setTimeout(resolve, delay));
        continue;
      }
      throw err;
    }
  }
}

async function parseGoogleApiError(res: Response, fallback: string): Promise<string> {
  const text = await res.text();
  try {
    const parsed = JSON.parse(text);
    if (parsed.error?.message) return parsed.error.message;
  } catch {}
  return text ? `${fallback}: ${text}` : fallback;
}

/**
 * Fetch spreadsheet metadata to verify connection and obtain sheet tab names & grid sizes
 */
export async function fetchSpreadsheetMetadata(
  spreadsheetId: string,
  token: string
): Promise<SpreadsheetMetadata> {
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
    spreadsheetId
  )}?fields=properties.title,sheets.properties(sheetId,title,gridProperties)`;
  const res = await fetchWithBackoff(url, {
    headers: { Authorization: `Bearer ${token}` },
  });

  if (!res.ok) {
    throw new Error(
      await parseGoogleApiError(res, `HTTP ${res.status}: Failed to access spreadsheet`)
    );
  }

  const data = await res.json();
  const title = data.properties?.title || 'Google Spreadsheet';
  const sheets: SheetTabProperty[] = (data.sheets || []).map((s: any) => ({
    sheetId: s.properties?.sheetId ?? 0,
    title: s.properties?.title || '',
    rowCount: s.properties?.gridProperties?.rowCount ?? 1000,
    columnCount: s.properties?.gridProperties?.columnCount ?? 26,
  }));
  const sheetTabs = sheets.map((s) => s.title);

  return { title, sheetTabs, sheets };
}

/**
 * Ensures that a destination sheet tab exists; creates it if missing
 */
export async function ensureSheetTabExists(
  spreadsheetId: string,
  token: string,
  sheetTitle: string
): Promise<number | undefined> {
  const meta = await fetchSpreadsheetMetadata(spreadsheetId, token);
  const existing = meta.sheets.find((s) => s.title === sheetTitle);
  if (existing) {
    return existing.sheetId;
  }

  const addUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
    spreadsheetId
  )}:batchUpdate`;
  const res = await fetchWithBackoff(addUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      requests: [
        {
          addSheet: {
            properties: {
              title: sheetTitle,
            },
          },
        },
      ],
    }),
  });

  if (!res.ok) {
    const errorBody = await res.text();
    console.error('Failed to add sheet tab:', errorBody);
    return undefined;
  }
  const body = await res.json();
  return body?.replies?.[0]?.addSheet?.properties?.sheetId;
}

/**
 * Ensures that the header row is present in a legacy category sheet tab
 */
export async function ensureSheetHeaders(
  spreadsheetId: string,
  token: string,
  sheetTitle: string,
  headers: string[]
): Promise<void> {
  const readUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
    spreadsheetId
  )}/values/${encodeURIComponent(
    buildA1Range(sheetTitle, 'A1:Z1')
  )}?valueRenderOption=UNFORMATTED_VALUE`;

  const readRes = await fetchWithBackoff(readUrl, {
    headers: { Authorization: `Bearer ${token}` },
  });

  if (readRes.ok) {
    const readData = await readRes.json();
    if (readData.values && readData.values.length > 0 && readData.values[0].length > 0) {
      return;
    }
  }

  const writeUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
    spreadsheetId
  )}/values/${encodeURIComponent(
    buildA1Range(sheetTitle, 'A1:Z1')
  )}?valueInputOption=USER_ENTERED`;

  await fetchWithBackoff(writeUrl, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      values: [headers],
    }),
  });
}

/**
 * Builds the 4-row banner + KPI formula bar + column header block for a dedicated Per-Meter table.
 */
export function buildPerMeterBannerRows(
  meter: MeterDefinition,
  category: MeterCategory,
  rangeStartRow = 5,
  rangeEndRow?: number
): (string | number)[][] {
  const endRef = rangeEndRow ? `${rangeEndRow}` : '';
  const row1: (string | number)[] = [
    `GATHONI PARK FARM — ${meter.name.toUpperCase()}`,
    '',
    'Category:',
    CATEGORY_LABELS[category],
    'Meter ID:',
    meter.id,
    'Meter No:',
    meter.meterNumber || '—',
    'Location:',
    meter.location,
  ];

  let row2: (string | number)[] = [];
  if (category === 'water_weekly') {
    row2 = [
      'TOTAL READINGS:',
      `=COUNTA(A${rangeStartRow}:A${endRef})`,
      'TOTAL CONSUMPTION (m³):',
      `=SUM(G${rangeStartRow}:G${endRef})`,
      'EST. TOTAL COST (KSh):',
      `=SUM(H${rangeStartRow}:H${endRef})`,
      'AVG WEEKLY (m³):',
      `=IFERROR(AVERAGE(G${rangeStartRow}:G${endRef}),0)`,
      'TARIFF (KSh/m³):',
      DEFAULT_WATER_RATE_PER_M3,
    ];
  } else if (category === 'water_daily_special') {
    row2 = [
      'TOTAL DAYS:',
      `=COUNTA(A${rangeStartRow}:A${endRef})`,
      'DAY TOTAL (m³):',
      `=SUM(H${rangeStartRow}:H${endRef})`,
      'NIGHT TOTAL (m³):',
      `=SUM(I${rangeStartRow}:I${endRef})`,
      '24HR TOTAL (m³):',
      `=SUM(J${rangeStartRow}:J${endRef})`,
      'AVG DAILY (m³):',
      `=IFERROR(AVERAGE(J${rangeStartRow}:J${endRef}),0)`,
    ];
  } else if (category === 'electricity_postpaid') {
    row2 = [
      'TOTAL READINGS:',
      `=COUNTA(A${rangeStartRow}:A${endRef})`,
      'TOTAL CONSUMPTION (kWh):',
      `=SUM(E${rangeStartRow}:E${endRef})`,
      'TOTAL BILLED (KSh):',
      `=SUM(G${rangeStartRow}:G${endRef})`,
      'AVG TARIFF (KSh/kWh):',
      `=IFERROR(AVERAGE(F${rangeStartRow}:F${endRef}),0)`,
    ];
  } else {
    row2 = [
      'TOTAL TOKENS:',
      `=COUNTA(A${rangeStartRow}:A${endRef})`,
      'TOTAL UNITS (kWh):',
      `=SUM(D${rangeStartRow}:D${endRef})`,
      'GROSS PAID (KSh):',
      `=SUM(E${rangeStartRow}:E${endRef})`,
      'NET TOKEN AMT (KSh):',
      `=SUM(F${rangeStartRow}:F${endRef})`,
      'AVG RATE (KSh/kWh):',
      `=IFERROR(AVERAGE(G${rangeStartRow}:G${endRef}),0)`,
    ];
  }

  const row3: (string | number)[] = [''];
  const row4: (string | number)[] = [...PER_METER_HEADERS[category]];
  return [row1, row2, row3, row4];
}

/**
 * Ensures that a dedicated per-meter tab has its 4-row banner & table headers
 */
export async function ensurePerMeterBannerAndHeaders(
  spreadsheetId: string,
  token: string,
  sheetTitle: string,
  meter: MeterDefinition,
  category: MeterCategory
): Promise<number> {
  const readUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
    spreadsheetId
  )}/values/${encodeURIComponent(
    buildA1Range(sheetTitle, 'A1:O5')
  )}?valueRenderOption=UNFORMATTED_VALUE`;

  const readRes = await fetchWithBackoff(readUrl, {
    headers: { Authorization: `Bearer ${token}` },
  });

  if (readRes.ok) {
    const readData = await readRes.json();
    const vals: any[][] = readData.values || [];
    const row4First = String(vals[3]?.[0] || '').trim().toLowerCase();
    const row1First = String(vals[0]?.[0] || '').trim().toLowerCase();
    if (row4First === 'record id') {
      return 5;
    }
    if (vals.length > 0 && (row1First === 'record id' || row1First === 'id')) {
      // Legacy unformatted sheet starting at row 1 — keep existing structure intact
      return 2;
    }
  }

  const bannerRows = buildPerMeterBannerRows(meter, category, 5);
  const lastCol = colIndexToLetter(PER_METER_HEADERS[category].length);
  const writeUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
    spreadsheetId
  )}/values/${encodeURIComponent(
    buildA1Range(sheetTitle, `A1:${lastCol}4`)
  )}?valueInputOption=USER_ENTERED`;

  await fetchWithBackoff(writeUrl, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      values: bannerRows,
    }),
  });

  return 5;
}

/**
 * Convert a system record into row values for Consolidated Category Tabs
 */
export function recordToRowValues(
  category: MeterCategory,
  record: any
): (string | number)[] {
  const meter = getMeterDefinition(record.meterId, category);
  const nowIso = new Date().toISOString();

  switch (category) {
    case 'water_weekly': {
      const r = record as WaterWeeklyReading;
      return [
        r.id,
        r.startDate || '',
        r.endDate || r.date,
        meter.id,
        meter.name,
        meter.location,
        r.previousReading,
        r.endReading,
        r.consumption,
        Number((r.consumption * DEFAULT_WATER_RATE_PER_M3).toFixed(2)),
        r.isRollover ? 'Yes' : 'No',
        r.photoUrl ? 'Attached' : 'None',
        r.notes || '',
        nowIso,
      ];
    }
    case 'water_daily_special': {
      const r = record as WaterDailyReading;
      return [
        r.id,
        r.displayDate || r.date,
        r.date,
        meter.id,
        meter.name,
        r.startTime,
        r.endTime,
        r.startReading,
        r.endReading,
        r.dayConsumption,
        r.nightConsumption,
        r.totalConsumption,
        r.runningTotal !== undefined ? r.runningTotal : '',
        r.startPhotoUrl ? 'Attached' : 'None',
        r.endPhotoUrl ? 'Attached' : 'None',
        r.notes || '',
        nowIso,
      ];
    }
    case 'electricity_postpaid': {
      const r = record as ElectricityPostpaidReading;
      return [
        r.id,
        r.date,
        meter.id,
        meter.name,
        meter.meterNumber || '',
        meter.location,
        r.previousReading,
        r.endReading,
        r.consumption,
        r.tariffRateKsh,
        r.billAmountKsh,
        r.isRollover ? 'Yes' : 'No',
        r.photoUrl ? 'Attached' : 'None',
        r.notes || '',
        nowIso,
      ];
    }
    case 'electricity_prepaid': {
      const r = record as ElectricityPrepaidToken;
      return [
        r.id,
        r.date,
        meter.id,
        meter.name,
        meter.meterNumber || '',
        r.tokenNumber,
        r.tokenUnitsKwh,
        r.grossAmountKsh,
        r.netTokenAmountKsh,
        r.effectiveRateKshPerKwh,
        r.receiptPhotoUrl ? 'Attached' : 'None',
        r.notes || '',
        nowIso,
      ];
    }
  }
}

/**
 * Convert a system record into row values for a Dedicated Per-Meter Table
 */
export function recordToPerMeterRowValues(
  category: MeterCategory,
  record: any
): (string | number)[] {
  const nowIso = new Date().toISOString();

  switch (category) {
    case 'water_weekly': {
      const r = record as WaterWeeklyReading;
      return [
        r.id,
        r.startDate || '',
        r.endDate || r.date,
        r.date,
        r.previousReading,
        r.endReading,
        r.consumption,
        Number((r.consumption * DEFAULT_WATER_RATE_PER_M3).toFixed(2)),
        r.isRollover ? 'Yes' : 'No',
        r.photoUrl ? 'Attached' : 'None',
        r.notes || '',
        nowIso,
      ];
    }
    case 'water_daily_special': {
      const r = record as WaterDailyReading;
      return [
        r.id,
        r.displayDate || r.date,
        r.date,
        r.startTime,
        r.endTime,
        r.startReading,
        r.endReading,
        r.dayConsumption,
        r.nightConsumption,
        r.totalConsumption,
        r.runningTotal !== undefined ? r.runningTotal : '',
        r.startPhotoUrl ? 'Attached' : 'None',
        r.endPhotoUrl ? 'Attached' : 'None',
        r.notes || '',
        nowIso,
      ];
    }
    case 'electricity_postpaid': {
      const r = record as ElectricityPostpaidReading;
      return [
        r.id,
        r.date,
        r.previousReading,
        r.endReading,
        r.consumption,
        r.tariffRateKsh,
        r.billAmountKsh,
        r.isRollover ? 'Yes' : 'No',
        r.photoUrl ? 'Attached' : 'None',
        r.notes || '',
        nowIso,
      ];
    }
    case 'electricity_prepaid': {
      const r = record as ElectricityPrepaidToken;
      return [
        r.id,
        r.date,
        r.tokenNumber,
        r.tokenUnitsKwh,
        r.grossAmountKsh,
        r.netTokenAmountKsh,
        r.effectiveRateKshPerKwh,
        r.receiptPhotoUrl ? 'Attached' : 'None',
        r.notes || '',
        nowIso,
      ];
    }
  }
}

/**
 * Searches Column A for record ID. Returns 1-indexed row number or -1 if not found.
 */
export async function findRowIndexByRecordId(
  spreadsheetId: string,
  token: string,
  sheetTitle: string,
  recordId: string
): Promise<number> {
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
    spreadsheetId
  )}/values/${encodeURIComponent(
    buildA1Range(sheetTitle, 'A:A')
  )}?valueRenderOption=UNFORMATTED_VALUE`;

  const res = await fetchWithBackoff(url, {
    headers: { Authorization: `Bearer ${token}` },
  });

  if (!res.ok) return -1;
  const data = await res.json();
  const rows = data.values as any[][] | undefined;
  if (!rows || rows.length === 0) return -1;

  for (let i = 0; i < rows.length; i++) {
    const val = rows[i]?.[0];
    if (val !== undefined && String(val).trim() === String(recordId).trim()) {
      return i + 1;
    }
  }
  return -1;
}

/**
 * Upsert a single record into Google Sheets (used for immediate event triggers).
 * Respects config.syncLayout: routes directly to the meter's own tab when 'per_meter_tabs' is active.
 */
export async function upsertRecordToSheet(
  category: MeterCategory,
  record: any,
  config: GoogleSheetsConfig,
  token: string
): Promise<{ action: 'insert' | 'update'; rowNumber: number; targetSheet: string }> {
  if (!config.spreadsheetId) {
    throw new Error('Spreadsheet ID is not configured');
  }

  const layout: SpreadsheetSyncLayout = config.syncLayout || 'per_meter_tabs';
  const usePerMeterTab = layout === 'per_meter_tabs' && Boolean(record?.meterId);
  const sheetTitle = usePerMeterTab
    ? getMeterTabTitle(record.meterId, config, category)
    : config.worksheets[category] || 'Sheet1';
  const meter = getMeterDefinition(record.meterId || category, category);

  // 1. Ensure sheet tab & appropriate header/banner exist
  await ensureSheetTabExists(config.spreadsheetId, token, sheetTitle);
  let rowValues: (string | number)[];
  if (usePerMeterTab) {
    const dataStartRow = await ensurePerMeterBannerAndHeaders(
      config.spreadsheetId,
      token,
      sheetTitle,
      meter,
      category
    );
    rowValues =
      dataStartRow === 5
        ? recordToPerMeterRowValues(category, record)
        : recordToRowValues(category, record);
  } else {
    await ensureSheetHeaders(
      config.spreadsheetId,
      token,
      sheetTitle,
      HEADERS_MAPPING[category]
    );
    rowValues = recordToRowValues(category, record);
  }

  // 2. Check if row already exists by Record ID in Column A
  const existingRow = await findRowIndexByRecordId(
    config.spreadsheetId,
    token,
    sheetTitle,
    record.id
  );

  if (existingRow > 0) {
    const updateUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      config.spreadsheetId
    )}/values/${encodeURIComponent(
      buildA1Range(sheetTitle, `A${existingRow}:Z${existingRow}`)
    )}?valueInputOption=USER_ENTERED`;

    const res = await fetchWithBackoff(updateUrl, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        values: [rowValues],
      }),
    });

    if (!res.ok) {
      throw new Error(
        await parseGoogleApiError(res, `Failed to update row ${existingRow}`)
      );
    }

    addSyncLog({
      category,
      action: 'update',
      recordId: record.id,
      meterName: meter.name,
      status: 'success',
      details: `Updated row ${existingRow} in '${sheetTitle}' (ID: ${record.id})`,
      targetSheet: sheetTitle,
    });

    return { action: 'update', rowNumber: existingRow, targetSheet: sheetTitle };
  } else {
    const appendUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      config.spreadsheetId
    )}/values/${encodeURIComponent(
      buildA1Range(sheetTitle, 'A:Z')
    )}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`;

    const res = await fetchWithBackoff(appendUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        values: [rowValues],
      }),
    });

    if (!res.ok) {
      throw new Error(await parseGoogleApiError(res, 'Failed to append row'));
    }

    const appendData = await res.json();
    const updatedRange = appendData.updates?.updatedRange || '';

    addSyncLog({
      category,
      action: 'insert',
      recordId: record.id,
      meterName: meter.name,
      status: 'success',
      details: `Appended new row in '${sheetTitle}' (${updatedRange})`,
      targetSheet: sheetTitle,
    });

    return { action: 'insert', rowNumber: 0, targetSheet: sheetTitle };
  }
}

/**
 * Legacy Category-level batch synchronization for a single worksheet ('category_tabs' mode).
 */
export async function batchSyncCategoryRecords(
  category: MeterCategory,
  records: any[],
  config: GoogleSheetsConfig,
  token: string,
  onProgress?: (stepText: string) => void
): Promise<{ inserted: number; updated: number }> {
  if (records.length === 0) return { inserted: 0, updated: 0 };

  const sheetTitle = config.worksheets[category] || 'Sheet1';
  const headers = HEADERS_MAPPING[category];

  const readUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
    config.spreadsheetId
  )}/values/${encodeURIComponent(
    buildA1Range(sheetTitle, 'A:Z')
  )}?valueRenderOption=UNFORMATTED_VALUE`;

  const readRes = await fetchWithBackoff(readUrl, {
    headers: { Authorization: `Bearer ${token}` },
  });

  let existingRows: any[][] = [];
  if (readRes.ok) {
    const readData = await readRes.json();
    existingRows = readData.values || [];
  } else if (readRes.status === 404 || readRes.status === 400) {
    await ensureSheetTabExists(config.spreadsheetId, token, sheetTitle);
  } else {
    throw new Error(
      await parseGoogleApiError(
        readRes,
        `HTTP ${readRes.status}: Failed to read worksheet '${sheetTitle}'`
      )
    );
  }

  const idToRowIndex = new Map<string, number>();
  let hasHeaders = false;

  if (existingRows.length > 0) {
    const firstCell = String(existingRows[0]?.[0] || '').trim();
    if (firstCell.toLowerCase().includes('record') || firstCell.toLowerCase().includes('id')) {
      hasHeaders = true;
    }

    for (let r = 0; r < existingRows.length; r++) {
      const cellVal = existingRows[r]?.[0];
      if (cellVal !== undefined && cellVal !== null) {
        const idStr = String(cellVal).trim();
        if (idStr && idStr.toLowerCase() !== 'record id') {
          idToRowIndex.set(idStr, r + 1);
        }
      }
    }
  }

  const toUpdateRanges: { range: string; values: (string | number)[][] }[] = [];
  const toAppendRows: (string | number)[][] = [];

  if (!hasHeaders && existingRows.length === 0) {
    toAppendRows.push(headers);
  }

  for (const record of records) {
    const rowValues = recordToRowValues(category, record);
    const existingRow = idToRowIndex.get(String(record.id).trim());

    if (existingRow && existingRow > 0) {
      toUpdateRanges.push({
        range: buildA1Range(sheetTitle, `A${existingRow}:Z${existingRow}`),
        values: [rowValues],
      });
    } else {
      toAppendRows.push(rowValues);
    }
  }

  if (toUpdateRanges.length > 0) {
    onProgress?.(`Updating ${toUpdateRanges.length} existing rows in '${sheetTitle}'...`);
    const chunkSize = 100;
    for (let i = 0; i < toUpdateRanges.length; i += chunkSize) {
      const chunk = toUpdateRanges.slice(i, i + chunkSize);
      const batchUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
        config.spreadsheetId
      )}/values:batchUpdate`;

      const updateRes = await fetchWithBackoff(batchUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          valueInputOption: 'USER_ENTERED',
          data: chunk,
        }),
      });

      if (!updateRes.ok) {
        throw new Error(
          await parseGoogleApiError(updateRes, `Failed to batch update '${sheetTitle}'`)
        );
      }
    }
  }

  if (toAppendRows.length > 0) {
    onProgress?.(`Appending ${toAppendRows.length} new records to '${sheetTitle}'...`);
    const appendUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      config.spreadsheetId
    )}/values/${encodeURIComponent(
      buildA1Range(sheetTitle, 'A:Z')
    )}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`;

    const appendRes = await fetchWithBackoff(appendUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        values: toAppendRows,
      }),
    });

    if (!appendRes.ok) {
      throw new Error(
        await parseGoogleApiError(appendRes, `Failed to batch append to '${sheetTitle}'`)
      );
    }
  }

  const inserted = toAppendRows.length - (!hasHeaders && existingRows.length === 0 ? 1 : 0);
  const updated = toUpdateRanges.length;

  addSyncLog({
    category,
    action: 'bulk_sync',
    status: 'success',
    details: `Worksheet '${sheetTitle}': ${inserted} appended, ${updated} updated in batch.`,
    targetSheet: sheetTitle,
  });

  return { inserted: Math.max(0, inserted), updated };
}

// ---------------- Styling Helpers for Google Sheets API ----------------

interface RgbColor {
  red: number;
  green: number;
  blue: number;
}

const CATEGORY_TAB_COLORS: Record<MeterCategory | 'summary', RgbColor> = {
  summary: { red: 0.02, green: 0.59, blue: 0.41 }, // Emerald
  water_weekly: { red: 0.15, green: 0.39, blue: 0.92 }, // Blue
  water_daily_special: { red: 0.05, green: 0.58, blue: 0.53 }, // Teal
  electricity_postpaid: { red: 0.49, green: 0.23, blue: 0.93 }, // Purple
  electricity_prepaid: { red: 0.85, green: 0.47, blue: 0.02 }, // Amber
};

const CATEGORY_HEADER_COLORS: Record<MeterCategory | 'summary', RgbColor> = {
  summary: { red: 0.02, green: 0.37, blue: 0.27 },
  water_weekly: { red: 0.12, green: 0.25, blue: 0.69 },
  water_daily_special: { red: 0.07, green: 0.37, blue: 0.35 },
  electricity_postpaid: { red: 0.36, green: 0.13, blue: 0.71 },
  electricity_prepaid: { red: 0.57, green: 0.25, blue: 0.05 },
};

function buildSheetFormatRequests(
  sheetId: number,
  colorKey: MeterCategory | 'summary',
  colCount: number,
  totalRows: number,
  headerRowIdx: number, // 0-indexed (3 for row 4)
  kpiRowIdx: number | null // 0-indexed (1 for row 2)
): any[] {
  const requests: any[] = [
    // Freeze top rows + set tab color
    {
      updateSheetProperties: {
        properties: {
          sheetId,
          tabColorStyle: { rgbColor: CATEGORY_TAB_COLORS[colorKey] },
          gridProperties: { frozenRowCount: headerRowIdx + 1 },
        },
        fields: 'tabColorStyle,gridProperties.frozenRowCount',
      },
    },
    // Row 1 Title Banner
    {
      repeatCell: {
        range: {
          sheetId,
          startRowIndex: 0,
          endRowIndex: 1,
          startColumnIndex: 0,
          endColumnIndex: colCount,
        },
        cell: {
          userEnteredFormat: {
            backgroundColor: { red: 0.06, green: 0.09, blue: 0.16 },
            textFormat: {
              foregroundColor: { red: 1, green: 1, blue: 1 },
              bold: true,
              fontSize: 10,
            },
            verticalAlignment: 'MIDDLE',
          },
        },
        fields: 'userEnteredFormat(backgroundColor,textFormat,verticalAlignment)',
      },
    },
    // Header Row (Row 4)
    {
      repeatCell: {
        range: {
          sheetId,
          startRowIndex: headerRowIdx,
          endRowIndex: headerRowIdx + 1,
          startColumnIndex: 0,
          endColumnIndex: colCount,
        },
        cell: {
          userEnteredFormat: {
            backgroundColor: CATEGORY_HEADER_COLORS[colorKey],
            textFormat: {
              foregroundColor: { red: 1, green: 1, blue: 1 },
              bold: true,
              fontSize: 10,
            },
            verticalAlignment: 'MIDDLE',
            wrapStrategy: 'WRAP',
          },
        },
        fields:
          'userEnteredFormat(backgroundColor,textFormat,verticalAlignment,wrapStrategy)',
      },
    },
    // Auto-resize columns cleanly
    {
      autoResizeDimensions: {
        dimensions: {
          sheetId,
          dimension: 'COLUMNS',
          startIndex: 0,
          endIndex: colCount,
        },
      },
    },
  ];

  if (kpiRowIdx !== null) {
    requests.push({
      repeatCell: {
        range: {
          sheetId,
          startRowIndex: kpiRowIdx,
          endRowIndex: kpiRowIdx + 1,
          startColumnIndex: 0,
          endColumnIndex: colCount,
        },
        cell: {
          userEnteredFormat: {
            backgroundColor: { red: 0.93, green: 0.99, blue: 0.96 },
            textFormat: {
              foregroundColor: { red: 0.02, green: 0.37, blue: 0.27 },
              bold: true,
              fontSize: 10,
            },
            verticalAlignment: 'MIDDLE',
          },
        },
        fields: 'userEnteredFormat(backgroundColor,textFormat,verticalAlignment)',
      },
    });
  }

  if (totalRows > headerRowIdx + 1) {
    // Apply clean grid borders & native filter on table
    requests.push(
      {
        updateBorders: {
          range: {
            sheetId,
            startRowIndex: headerRowIdx,
            endRowIndex: totalRows,
            startColumnIndex: 0,
            endColumnIndex: colCount,
          },
          top: { style: 'SOLID', color: { red: 0.8, green: 0.84, blue: 0.88 } },
          bottom: { style: 'SOLID', color: { red: 0.8, green: 0.84, blue: 0.88 } },
          left: { style: 'SOLID', color: { red: 0.8, green: 0.84, blue: 0.88 } },
          right: { style: 'SOLID', color: { red: 0.8, green: 0.84, blue: 0.88 } },
          innerHorizontal: {
            style: 'SOLID',
            color: { red: 0.91, green: 0.93, blue: 0.96 },
          },
          innerVertical: {
            style: 'SOLID',
            color: { red: 0.91, green: 0.93, blue: 0.96 },
          },
        },
      },
      {
        setBasicFilter: {
          filter: {
            range: {
              sheetId,
              startRowIndex: headerRowIdx,
              endRowIndex: totalRows,
              startColumnIndex: 0,
              endColumnIndex: colCount,
            },
          },
        },
      }
    );
  }

  return requests;
}

function buildOverviewSummaryRows(
  groups: MeterTableGroup[],
  totalCount: number,
  layout: SpreadsheetSyncLayout,
  worksheets: GoogleSheetsConfig['worksheets']
): (string | number)[][] {
  const nowIso = new Date().toISOString();
  const row1: (string | number)[] = [
    'GATHONI PARK FARM — MASTER METERS DIRECTORY & CONSUMPTION SUMMARY',
    '',
    'Layout:',
    layout === 'per_meter_tabs'
      ? 'Dedicated Tab & Table Per Meter'
      : layout === 'category_stacked_tables'
      ? 'Category Tabs (Stacked Meter Tables)'
      : 'Category Tabs (Combined)',
    'Synced At:',
    nowIso,
  ];
  const row2: (string | number)[] = [
    'TOTAL METERS:',
    groups.length,
    'TOTAL RECORDS:',
    totalCount,
    'WATER COST EST (KSh):',
    Number(
      groups
        .filter((g) => g.category.startsWith('water'))
        .reduce((acc, g) => acc + g.totalCostKsh, 0)
        .toFixed(2)
    ),
    'ELECTRICITY COST (KSh):',
    Number(
      groups
        .filter((g) => g.category.startsWith('electricity'))
        .reduce((acc, g) => acc + g.totalCostKsh, 0)
        .toFixed(2)
    ),
  ];
  const row3: (string | number)[] = [''];
  const row4: (string | number)[] = [...OVERVIEW_SUMMARY_HEADERS];

  const dataRows: (string | number)[][] = groups.map((g) => {
    const targetTab =
      layout === 'per_meter_tabs'
        ? g.tabTitle
        : worksheets[g.category] || CATEGORY_LABELS[g.category];
    return [
      g.meter.id,
      g.meter.name,
      CATEGORY_LABELS[g.category],
      g.meter.meterNumber || '—',
      g.meter.location,
      g.meter.unit,
      g.meter.schedule,
      g.records.length,
      g.totalConsumption,
      g.totalCostKsh,
      g.latestDate,
      targetTab,
    ];
  });

  return [row1, row2, row3, row4, ...dataRows];
}

/**
 * Sync Mode 1 (Default): Separate Tab & Table Per Meter + Overview Summary Tab.
 * Quota-optimized: executes in ~4 API calls total regardless of meter count.
 */
async function pushPerMeterTabs(
  groups: MeterTableGroup[],
  totalCount: number,
  config: GoogleSheetsConfig,
  token: string,
  onProgress?: (progressText: string, current: number, total: number) => void
): Promise<{ inserted: number; updated: number; tablesSynced: number }> {
  const summaryTitle = sanitizeSheetTabTitle(
    config.summarySheetName || DEFAULT_SUMMARY_SHEET_NAME,
    DEFAULT_SUMMARY_SHEET_NAME
  );

  onProgress?.('Checking spreadsheet tabs & capacity...', 1, 5);
  let meta = await fetchSpreadsheetMetadata(config.spreadsheetId, token);
  const existingSheetMap = new Map(meta.sheets.map((s) => [s.title, s]));

  // Prepare structural batchUpdate requests (missing tabs + row capacity check)
  const structureRequests: any[] = [];
  const targetTabs: {
    title: string;
    colorKey: MeterCategory | 'summary';
    neededRows: number;
    colCount: number;
  }[] = [
    {
      title: summaryTitle,
      colorKey: 'summary',
      neededRows: Math.max(200, groups.length + 50),
      colCount: OVERVIEW_SUMMARY_HEADERS.length,
    },
    ...groups.map((g) => ({
      title: g.tabTitle,
      colorKey: g.category,
      neededRows: Math.max(1000, g.records.length + 200),
      colCount: PER_METER_HEADERS[g.category].length,
    })),
  ];

  for (const t of targetTabs) {
    const existing = existingSheetMap.get(t.title);
    if (!existing) {
      structureRequests.push({
        addSheet: {
          properties: {
            title: t.title,
            tabColorStyle: { rgbColor: CATEGORY_TAB_COLORS[t.colorKey] },
            gridProperties: {
              rowCount: t.neededRows,
              columnCount: Math.max(20, t.colCount + 2),
              frozenRowCount: 4,
            },
          },
        },
      });
    } else if (existing.rowCount < t.neededRows) {
      structureRequests.push({
        appendDimension: {
          sheetId: existing.sheetId,
          dimension: 'ROWS',
          length: t.neededRows - existing.rowCount,
        },
      });
    }
  }

  if (structureRequests.length > 0) {
    onProgress?.(
      `Creating ${structureRequests.length} dedicated meter sheet tab(s)...`,
      2,
      5
    );
    const structUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      config.spreadsheetId
    )}:batchUpdate`;
    const structRes = await fetchWithBackoff(structUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ requests: structureRequests }),
    });
    if (!structRes.ok) {
      throw new Error(
        await parseGoogleApiError(structRes, 'Failed to provision meter tabs')
      );
    }
    meta = await fetchSpreadsheetMetadata(config.spreadsheetId, token);
  }

  const sheetMapAfter = new Map(meta.sheets.map((s) => [s.title, s]));

  // Step 3: Batch-read all target meter tabs in minimal values:batchGet calls
  onProgress?.(
    `Reading existing records across ${groups.length} meter tables...`,
    3,
    5
  );
  const existingRowsByTab = new Map<string, any[][]>();
  const batchChunkSize = 25;
  for (let i = 0; i < groups.length; i += batchChunkSize) {
    const chunk = groups.slice(i, i + batchChunkSize);
    const rangeParams = chunk
      .map((g) => `ranges=${encodeURIComponent(buildA1Range(g.tabTitle, 'A1:Z'))}`)
      .join('&');
    const batchGetUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      config.spreadsheetId
    )}/values:batchGet?${rangeParams}&valueRenderOption=UNFORMATTED_VALUE`;

    const getRes = await fetchWithBackoff(batchGetUrl, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!getRes.ok) {
      throw new Error(
        await parseGoogleApiError(getRes, 'Failed to read existing meter tables')
      );
    }
    const getData = await getRes.json();
    const valueRanges: any[] = getData.valueRanges || [];
    chunk.forEach((g, idx) => {
      existingRowsByTab.set(g.tabTitle, valueRanges[idx]?.values || []);
    });
  }

  // Step 4: Build one unified values:batchUpdate payload for Overview Summary + all Meter Tabs
  const valueData: { range: string; values: (string | number)[][] }[] = [];
  const formatRequests: any[] = [];
  let totalInserted = 0;
  let totalUpdated = 0;

  // Overview Summary payload (pad trailing clear rows so removed empty meters don't leave ghosts)
  const summaryRows = buildOverviewSummaryRows(
    groups,
    totalCount,
    'per_meter_tabs',
    config.worksheets
  );
  const summaryLastCol = colIndexToLetter(OVERVIEW_SUMMARY_HEADERS.length);
  const summaryPadded = [
    ...summaryRows,
    ...Array.from({ length: 20 }, () =>
      Array(OVERVIEW_SUMMARY_HEADERS.length).fill('')
    ),
  ];
  valueData.push({
    range: buildA1Range(summaryTitle, `A1:${summaryLastCol}${summaryPadded.length}`),
    values: summaryPadded,
  });

  const summarySheetMeta = sheetMapAfter.get(summaryTitle);
  if (summarySheetMeta) {
    formatRequests.push(
      ...buildSheetFormatRequests(
        summarySheetMeta.sheetId,
        'summary',
        OVERVIEW_SUMMARY_HEADERS.length,
        summaryRows.length,
        3,
        1
      )
    );
  }

  for (const group of groups) {
    const existingRows = existingRowsByTab.get(group.tabTitle) || [];
    const headers = PER_METER_HEADERS[group.category];
    const lastCol = colIndexToLetter(headers.length);

    // Check if tab has our 4-row banner+headers or legacy 1-row headers or is empty
    const row4ColA = String(existingRows[3]?.[0] || '').trim().toLowerCase();
    const row1ColA = String(existingRows[0]?.[0] || '').trim().toLowerCase();
    const isLegacyLayout =
      existingRows.length > 0 &&
      row4ColA !== 'record id' &&
      (row1ColA === 'record id' || row1ColA === 'id');

    const idToRowIndex = new Map<string, number>();
    for (let r = 0; r < existingRows.length; r++) {
      const cell = existingRows[r]?.[0];
      if (cell !== undefined && cell !== null) {
        const idStr = String(cell).trim();
        if (
          idStr &&
          idStr.toLowerCase() !== 'record id' &&
          !idStr.startsWith('GATHONI PARK') &&
          !idStr.startsWith('TOTAL ')
        ) {
          idToRowIndex.set(idStr, r + 1);
        }
      }
    }

    const rowMapper = isLegacyLayout ? recordToRowValues : recordToPerMeterRowValues;
    const newRowsForTab: (string | number)[][] = [];
    let updatedInTab = 0;

    for (const record of group.records) {
      const rowValues = rowMapper(group.category, record);
      const existingRow = idToRowIndex.get(String(record.id).trim());
      if (existingRow && existingRow > 0) {
        valueData.push({
          range: buildA1Range(
            group.tabTitle,
            `A${existingRow}:${colIndexToLetter(rowValues.length)}${existingRow}`
          ),
          values: [rowValues],
        });
        updatedInTab++;
      } else {
        newRowsForTab.push(rowValues);
      }
    }

    if (!isLegacyLayout) {
      // Ensure top 4-row meter banner & headers are crisp and up to date
      const bannerRows = buildPerMeterBannerRows(group.meter, group.category, 5);
      valueData.push({
        range: buildA1Range(group.tabTitle, `A1:${lastCol}4`),
        values: bannerRows,
      });
    }

    let finalRowCount = Math.max(4, existingRows.length);
    if (newRowsForTab.length > 0) {
      const startAppendRow = isLegacyLayout
        ? Math.max(2, existingRows.length + 1)
        : Math.max(5, existingRows.length + 1);
      const endAppendRow = startAppendRow + newRowsForTab.length - 1;
      finalRowCount = Math.max(finalRowCount, endAppendRow);

      valueData.push({
        range: buildA1Range(
          group.tabTitle,
          `A${startAppendRow}:${colIndexToLetter(newRowsForTab[0].length)}${endAppendRow}`
        ),
        values: newRowsForTab,
      });
    }

    totalInserted += newRowsForTab.length;
    totalUpdated += updatedInTab;

    if (!isLegacyLayout) {
      const tabMeta = sheetMapAfter.get(group.tabTitle);
      if (tabMeta) {
        formatRequests.push(
          ...buildSheetFormatRequests(
            tabMeta.sheetId,
            group.category,
            headers.length,
            finalRowCount,
            3,
            1
          )
        );
      }
    }

    addSyncLog({
      category: group.category,
      action: 'bulk_sync',
      meterName: group.meter.name,
      status: 'success',
      details: `Meter table '${group.tabTitle}': ${newRowsForTab.length} added, ${updatedInTab} updated.`,
      targetSheet: group.tabTitle,
    });
  }

  // Write all values in chunked values:batchUpdate requests (max 500 ranges per call)
  onProgress?.(
    `Writing ${totalCount} readings across ${groups.length} individual meter tables...`,
    4,
    5
  );
  const writeChunkSize = 400;
  const batchWriteUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
    config.spreadsheetId
  )}/values:batchUpdate`;

  for (let i = 0; i < valueData.length; i += writeChunkSize) {
    const chunk = valueData.slice(i, i + writeChunkSize);
    const writeRes = await fetchWithBackoff(batchWriteUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: chunk,
      }),
    });
    if (!writeRes.ok) {
      throw new Error(
        await parseGoogleApiError(writeRes, 'Failed to write meter tables')
      );
    }
  }

  // Step 5: Apply clean table formatting (soft try/catch so data is never blocked)
  if (formatRequests.length > 0) {
    onProgress?.('Formatting meter tables, headers & column widths...', 5, 5);
    try {
      const fmtUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
        config.spreadsheetId
      )}:batchUpdate`;
      await fetchWithBackoff(fmtUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ requests: formatRequests }),
      });
    } catch (fmtErr) {
      console.warn('Non-fatal formatting warning:', fmtErr);
    }
  }

  return {
    inserted: totalInserted,
    updated: totalUpdated,
    tablesSynced: groups.length,
  };
}

/**
 * Sync Mode 2: Category Tabs with Separate Stacked Meter Tables inside each tab + Overview Summary.
 */
async function pushCategoryStackedTables(
  groups: MeterTableGroup[],
  totalCount: number,
  config: GoogleSheetsConfig,
  token: string,
  onProgress?: (progressText: string, current: number, total: number) => void
): Promise<{ inserted: number; updated: number; tablesSynced: number }> {
  const summaryTitle = sanitizeSheetTabTitle(
    config.summarySheetName || DEFAULT_SUMMARY_SHEET_NAME,
    DEFAULT_SUMMARY_SHEET_NAME
  );

  const categoryDefs: { cat: MeterCategory; title: string }[] = [
    { cat: 'water_weekly', title: config.worksheets.water_weekly || 'Weekly Water' },
    {
      cat: 'water_daily_special',
      title: config.worksheets.water_daily_special || 'Special Daily Water',
    },
    {
      cat: 'electricity_postpaid',
      title: config.worksheets.electricity_postpaid || 'Postpaid Electricity',
    },
    {
      cat: 'electricity_prepaid',
      title: config.worksheets.electricity_prepaid || 'Prepaid Electricity',
    },
  ];

  onProgress?.('Checking category tabs & table layout...', 1, 4);
  let meta = await fetchSpreadsheetMetadata(config.spreadsheetId, token);
  const existingMap = new Map(meta.sheets.map((s) => [s.title, s]));

  const activeCategoryTabs = categoryDefs.filter(({ cat }) =>
    groups.some((g) => g.category === cat)
  );

  const addReqs: any[] = [];
  if (!existingMap.has(summaryTitle)) {
    addReqs.push({
      addSheet: {
        properties: {
          title: summaryTitle,
          tabColorStyle: { rgbColor: CATEGORY_TAB_COLORS.summary },
          gridProperties: { rowCount: 300, columnCount: 16, frozenRowCount: 4 },
        },
      },
    });
  }
  for (const { cat, title } of activeCategoryTabs) {
    const catGroups = groups.filter((g) => g.category === cat);
    const neededRows = Math.max(
      1000,
      catGroups.reduce((s, g) => s + g.records.length + 8, 50)
    );
    const ex = existingMap.get(title);
    if (!ex) {
      addReqs.push({
        addSheet: {
          properties: {
            title,
            tabColorStyle: { rgbColor: CATEGORY_TAB_COLORS[cat] },
            gridProperties: { rowCount: neededRows, columnCount: 20 },
          },
        },
      });
    } else if (ex.rowCount < neededRows) {
      addReqs.push({
        appendDimension: {
          sheetId: ex.sheetId,
          dimension: 'ROWS',
          length: neededRows - ex.rowCount,
        },
      });
    }
  }

  if (addReqs.length > 0) {
    const res = await fetchWithBackoff(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
        config.spreadsheetId
      )}:batchUpdate`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ requests: addReqs }),
      }
    );
    if (!res.ok) {
      throw new Error(
        await parseGoogleApiError(res, 'Failed to prepare category worksheets')
      );
    }
    meta = await fetchSpreadsheetMetadata(config.spreadsheetId, token);
  }

  const sheetMapAfter = new Map(meta.sheets.map((s) => [s.title, s]));

  // Clear active category tabs & summary tab cleanly before laying out stacked meter tables
  onProgress?.('Preparing clean stacked meter tables...', 2, 4);
  const rangesToClear = [
    buildA1Range(summaryTitle, 'A1:Z'),
    ...activeCategoryTabs.map((c) => buildA1Range(c.title, 'A1:Z')),
  ];
  await fetchWithBackoff(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      config.spreadsheetId
    )}/values:batchClear`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ ranges: rangesToClear }),
    }
  );

  // Build stacked blocks per category
  const valueData: { range: string; values: (string | number)[][] }[] = [];
  const formatRequests: any[] = [];
  let tablesSynced = 0;

  const summaryRows = buildOverviewSummaryRows(
    groups,
    totalCount,
    'category_stacked_tables',
    config.worksheets
  );
  valueData.push({
    range: buildA1Range(
      summaryTitle,
      `A1:${colIndexToLetter(OVERVIEW_SUMMARY_HEADERS.length)}${summaryRows.length}`
    ),
    values: summaryRows,
  });
  const sumSheet = sheetMapAfter.get(summaryTitle);
  if (sumSheet) {
    formatRequests.push(
      ...buildSheetFormatRequests(
        sumSheet.sheetId,
        'summary',
        OVERVIEW_SUMMARY_HEADERS.length,
        summaryRows.length,
        3,
        1
      )
    );
  }

  for (const { cat, title } of activeCategoryTabs) {
    const catGroups = groups.filter((g) => g.category === cat);
    const headers = PER_METER_HEADERS[cat];
    const colCount = headers.length;
    const lastCol = colIndexToLetter(colCount);
    const catSheet = sheetMapAfter.get(title);
    const sheetRows: (string | number)[][] = [];

    // Top Category Banner
    sheetRows.push([
      `GATHONI PARK FARM — ${CATEGORY_LABELS[cat].toUpperCase()} (PER-METER TABLES)`,
      '',
      'Meters:',
      catGroups.length,
      'Total Records:',
      catGroups.reduce((acc, g) => acc + g.records.length, 0),
    ]);
    sheetRows.push(['']);

    for (const group of catGroups) {
      const blockStartRowIdx = sheetRows.length; // 0-indexed
      const dataStart1Based = blockStartRowIdx + 5; // banner + KPI + blank + header => data
      const dataEnd1Based = dataStart1Based + Math.max(0, group.records.length - 1);

      const banner = buildPerMeterBannerRows(
        group.meter,
        cat,
        dataStart1Based,
        group.records.length > 0 ? dataEnd1Based : dataStart1Based
      );
      // banner is [titleRow, kpiRow, spacerRow, headerRow]
      sheetRows.push(banner[0]);
      sheetRows.push(banner[1]);
      sheetRows.push(banner[3]); // place header directly under KPI row for compact stacked table

      // Adjust dataStart because we omitted spacer row between KPI and Header
      const actualDataStart = blockStartRowIdx + 4;
      const actualDataEnd = Math.max(
        actualDataStart,
        actualDataStart + group.records.length - 1
      );
      // Rewrite banner row 2 formulas with exact actualDataStart:actualDataEnd
      const exactBanner = buildPerMeterBannerRows(
        group.meter,
        cat,
        actualDataStart,
        actualDataEnd
      );
      sheetRows[blockStartRowIdx + 1] = exactBanner[1];

      for (const rec of group.records) {
        sheetRows.push(recordToPerMeterRowValues(cat, rec));
      }

      const blockEndRowIdx = sheetRows.length; // exclusive

      if (catSheet) {
        formatRequests.push(
          {
            repeatCell: {
              range: {
                sheetId: catSheet.sheetId,
                startRowIndex: blockStartRowIdx,
                endRowIndex: blockStartRowIdx + 1,
                startColumnIndex: 0,
                endColumnIndex: colCount,
              },
              cell: {
                userEnteredFormat: {
                  backgroundColor: { red: 0.06, green: 0.09, blue: 0.16 },
                  textFormat: {
                    foregroundColor: { red: 1, green: 1, blue: 1 },
                    bold: true,
                    fontSize: 10,
                  },
                },
              },
              fields: 'userEnteredFormat(backgroundColor,textFormat)',
            },
          },
          {
            repeatCell: {
              range: {
                sheetId: catSheet.sheetId,
                startRowIndex: blockStartRowIdx + 1,
                endRowIndex: blockStartRowIdx + 2,
                startColumnIndex: 0,
                endColumnIndex: colCount,
              },
              cell: {
                userEnteredFormat: {
                  backgroundColor: { red: 0.93, green: 0.99, blue: 0.96 },
                  textFormat: {
                    foregroundColor: { red: 0.02, green: 0.37, blue: 0.27 },
                    bold: true,
                    fontSize: 10,
                  },
                },
              },
              fields: 'userEnteredFormat(backgroundColor,textFormat)',
            },
          },
          {
            repeatCell: {
              range: {
                sheetId: catSheet.sheetId,
                startRowIndex: blockStartRowIdx + 2,
                endRowIndex: blockStartRowIdx + 3,
                startColumnIndex: 0,
                endColumnIndex: colCount,
              },
              cell: {
                userEnteredFormat: {
                  backgroundColor: CATEGORY_HEADER_COLORS[cat],
                  textFormat: {
                    foregroundColor: { red: 1, green: 1, blue: 1 },
                    bold: true,
                    fontSize: 10,
                  },
                },
              },
              fields: 'userEnteredFormat(backgroundColor,textFormat)',
            },
          },
          {
            updateBorders: {
              range: {
                sheetId: catSheet.sheetId,
                startRowIndex: blockStartRowIdx + 2,
                endRowIndex: blockEndRowIdx,
                startColumnIndex: 0,
                endColumnIndex: colCount,
              },
              top: { style: 'SOLID', color: { red: 0.78, green: 0.82, blue: 0.87 } },
              bottom: { style: 'SOLID', color: { red: 0.78, green: 0.82, blue: 0.87 } },
              left: { style: 'SOLID', color: { red: 0.78, green: 0.82, blue: 0.87 } },
              right: { style: 'SOLID', color: { red: 0.78, green: 0.82, blue: 0.87 } },
              innerHorizontal: {
                style: 'SOLID',
                color: { red: 0.91, green: 0.93, blue: 0.96 },
              },
              innerVertical: {
                style: 'SOLID',
                color: { red: 0.91, green: 0.93, blue: 0.96 },
              },
            },
          }
        );
      }

      // Two blank spacer rows between meter tables
      sheetRows.push(['']);
      sheetRows.push(['']);
      tablesSynced++;
    }

    if (catSheet) {
      formatRequests.push({
        autoResizeDimensions: {
          dimensions: {
            sheetId: catSheet.sheetId,
            dimension: 'COLUMNS',
            startIndex: 0,
            endIndex: colCount,
          },
        },
      });
    }

    valueData.push({
      range: buildA1Range(title, `A1:${lastCol}${sheetRows.length}`),
      values: sheetRows,
    });

    addSyncLog({
      category: cat,
      action: 'bulk_sync',
      status: 'success',
      details: `Worksheet '${title}': Built ${catGroups.length} separate meter tables (${catGroups.reduce(
        (s, g) => s + g.records.length,
        0
      )} records).`,
      targetSheet: title,
    });
  }

  onProgress?.(`Writing ${tablesSynced} separated meter tables...`, 3, 4);
  const writeRes = await fetchWithBackoff(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      config.spreadsheetId
    )}/values:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: valueData,
      }),
    }
  );
  if (!writeRes.ok) {
    throw new Error(
      await parseGoogleApiError(writeRes, 'Failed to write stacked meter tables')
    );
  }

  if (formatRequests.length > 0) {
    onProgress?.('Styling stacked meter tables...', 4, 4);
    try {
      await fetchWithBackoff(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
          config.spreadsheetId
        )}:batchUpdate`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ requests: formatRequests }),
        }
      );
    } catch (fmtErr) {
      console.warn('Non-fatal formatting warning:', fmtErr);
    }
  }

  return { inserted: totalCount, updated: 0, tablesSynced };
}

export function disconnectSpreadsheet(): GoogleSheetsConfig {
  const current = getSheetsConfig();
  const resetConfig: GoogleSheetsConfig = {
    ...DEFAULT_SHEETS_CONFIG,
    autoSyncEnabled: current.autoSyncEnabled,
    syncLayout: current.syncLayout || 'per_meter_tabs',
    summarySheetName: current.summarySheetName || DEFAULT_SUMMARY_SHEET_NAME,
    includeEmptyMeters: current.includeEmptyMeters,
    worksheets: current.worksheets,
    meterWorksheets: current.meterWorksheets,
    lastSyncStatus: 'idle',
    lastSyncMessage: 'Spreadsheet unlinked by administrator.',
  };
  saveSheetsConfig(resetConfig);
  return resetConfig;
}

/**
 * Bulk synchronizes all local records to Google Sheets according to config.syncLayout.
 */
export async function pushAllLocalRecordsToSheet(
  weeklyWater: WaterWeeklyReading[],
  dailyWater: WaterDailyReading[],
  postpaidPower: ElectricityPostpaidReading[],
  prepaidTokens: ElectricityPrepaidToken[],
  config: GoogleSheetsConfig,
  token: string,
  onProgress?: (progressText: string, current: number, total: number) => void
): Promise<{
  totalSynced: number;
  inserted: number;
  updated: number;
  tablesSynced: number;
  durationSeconds: number;
}> {
  if (!config.spreadsheetId) {
    throw new Error('Spreadsheet ID is not configured');
  }

  const startTime = performance.now();
  const layout: SpreadsheetSyncLayout = config.syncLayout || 'per_meter_tabs';
  const totalCount =
    weeklyWater.length +
    dailyWater.length +
    postpaidPower.length +
    prepaidTokens.length;

  let totalInserted = 0;
  let totalUpdated = 0;
  let tablesSynced = 0;

  if (layout === 'per_meter_tabs') {
    const groups = buildMeterTableGroups(
      weeklyWater,
      dailyWater,
      postpaidPower,
      prepaidTokens,
      config
    );
    const res = await pushPerMeterTabs(
      groups,
      totalCount,
      config,
      token,
      onProgress
    );
    totalInserted = res.inserted;
    totalUpdated = res.updated;
    tablesSynced = res.tablesSynced;
  } else if (layout === 'category_stacked_tables') {
    const groups = buildMeterTableGroups(
      weeklyWater,
      dailyWater,
      postpaidPower,
      prepaidTokens,
      config
    );
    const res = await pushCategoryStackedTables(
      groups,
      totalCount,
      config,
      token,
      onProgress
    );
    totalInserted = res.inserted;
    totalUpdated = res.updated;
    tablesSynced = res.tablesSynced;
  } else {
    // Legacy 'category_tabs' mode
    onProgress?.('Verifying spreadsheet metadata...', 0, 5);
    const meta = await fetchSpreadsheetMetadata(config.spreadsheetId, token);
    const existingTabTitles = new Set(meta.sheetTabs);

    const categories: { cat: MeterCategory; items: any[]; title: string }[] = [
      {
        cat: 'water_weekly',
        items: weeklyWater,
        title: config.worksheets.water_weekly || 'Weekly Water',
      },
      {
        cat: 'water_daily_special',
        items: dailyWater,
        title: config.worksheets.water_daily_special || 'Special Daily Water',
      },
      {
        cat: 'electricity_postpaid',
        items: postpaidPower,
        title: config.worksheets.electricity_postpaid || 'Postpaid Electricity',
      },
      {
        cat: 'electricity_prepaid',
        items: prepaidTokens,
        title: config.worksheets.electricity_prepaid || 'Prepaid Electricity',
      },
    ];

    const missingTabs = categories
      .map((c) => c.title)
      .filter((title) => !existingTabTitles.has(title));

    if (missingTabs.length > 0) {
      onProgress?.(`Provisioning ${missingTabs.length} missing sheet tabs...`, 1, 5);
      const addUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
        config.spreadsheetId
      )}:batchUpdate`;

      await fetchWithBackoff(addUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          requests: missingTabs.map((title) => ({
            addSheet: { properties: { title } },
          })),
        }),
      });
    }

    const activeCategories = categories.filter((c) => c.items.length > 0);
    tablesSynced = activeCategories.length;

    const syncResults = await Promise.all(
      activeCategories.map(async ({ cat, items, title }, idx) => {
        onProgress?.(
          `Syncing '${title}' (${items.length} records)...`,
          idx + 1,
          activeCategories.length
        );
        return batchSyncCategoryRecords(cat, items, config, token, (stepText) => {
          onProgress?.(stepText, idx + 1, activeCategories.length);
        });
      })
    );

    for (const r of syncResults) {
      totalInserted += r.inserted;
      totalUpdated += r.updated;
    }
  }

  const elapsedSeconds = Number(
    ((performance.now() - startTime) / 1000).toFixed(1)
  );

  const updatedConfig: GoogleSheetsConfig = {
    ...config,
    lastSyncTimestamp: Date.now(),
    lastSyncStatus: 'success',
    lastSyncMessage: `Synced ${tablesSynced} meter table(s) (${totalCount} records) in ${elapsedSeconds}s.`,
  };
  saveSheetsConfig(updatedConfig);

  addSyncLog({
    category: 'all',
    action: 'bulk_sync',
    status: 'success',
    details: `Pushed ${totalCount} records across ${tablesSynced} tables in ${elapsedSeconds}s (${totalInserted} new, ${totalUpdated} updated).`,
    targetSheet:
      layout === 'per_meter_tabs'
        ? `${tablesSynced} Meter Tabs`
        : layout === 'category_stacked_tables'
        ? 'Category Stacked Tables'
        : 'All Category Tabs',
  });

  return {
    totalSynced: totalCount,
    inserted: totalInserted,
    updated: totalUpdated,
    tablesSynced,
    durationSeconds: elapsedSeconds,
  };
}

export function isValidAppsScriptBridgeUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return (
      parsed.protocol === 'https:' &&
      (parsed.hostname === 'script.google.com' ||
        parsed.hostname === 'script.googleusercontent.com')
    );
  } catch {
    return false;
  }
}

export const APPS_SCRIPT_BRIDGE_TEMPLATE = `function doPost(e) {
  try {
    var payload = JSON.parse(e.postData.contents);
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheetName = payload.sheetTitle || 'Sheet1';
    var sheet = ss.getSheetByName(sheetName);
    if (!sheet) {
      sheet = ss.insertSheet(sheetName);
    }
    if (payload.headers && sheet.getLastRow() === 0) {
      sheet.appendRow(payload.headers);
    }
    if (payload.rowValues && payload.recordId) {
      var lastRow = sheet.getLastRow();
      var updated = false;
      if (lastRow > 0) {
        var ids = sheet.getRange(1, 1, lastRow, 1).getValues();
        for (var i = 0; i < ids.length; i++) {
          if (String(ids[i][0]).trim() === String(payload.recordId).trim()) {
            sheet.getRange(i + 1, 1, 1, payload.rowValues.length).setValues([payload.rowValues]);
            updated = true;
            break;
          }
        }
      }
      if (!updated) {
        sheet.appendRow(payload.rowValues);
      }
    }
    return ContentService
      .createTextOutput(JSON.stringify({ ok: true }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ ok: false, error: String(err) }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}`;

/**
 * Upserts a single record via the Owner's deployed Google Apps Script Web App bridge,
 * enabling automatic syncing from any browser without requiring staff to sign into Google.
 */
export async function pushRecordViaAppsScriptBridge(
  category: MeterCategory,
  record: any,
  config: GoogleSheetsConfig
): Promise<{ action: 'insert' | 'update'; targetSheet: string }> {
  const bridgeUrl = (config.appsScriptBridgeUrl || '').trim();
  if (!isValidAppsScriptBridgeUrl(bridgeUrl)) {
    throw new Error('Invalid Google Apps Script Web App URL');
  }

  const layout: SpreadsheetSyncLayout = config.syncLayout || 'per_meter_tabs';
  const usePerMeterTab = layout === 'per_meter_tabs' && Boolean(record?.meterId);
  const sheetTitle = usePerMeterTab
    ? getMeterTabTitle(record.meterId, config, category)
    : config.worksheets[category] || 'Sheet1';
  const meter = getMeterDefinition(record.meterId || category, category);

  const headers = usePerMeterTab
    ? PER_METER_HEADERS[category]
    : HEADERS_MAPPING[category];
  const rowValues = usePerMeterTab
    ? recordToPerMeterRowValues(category, record)
    : recordToRowValues(category, record);

  const res = await fetch(bridgeUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8',
    },
    body: JSON.stringify({
      action: 'upsert',
      sheetTitle,
      headers,
      recordId: record.id,
      rowValues,
    }),
  });

  if (!res.ok) {
    throw new Error(`Sheet Bridge HTTP ${res.status}`);
  }

  addSyncLog({
    category,
    action: 'insert',
    recordId: record.id,
    meterName: meter.name,
    status: 'success',
    details: `Synced via Shared Sheet Bridge to '${sheetTitle}' (ID: ${record.id})`,
    targetSheet: sheetTitle,
  });

  return { action: 'insert', targetSheet: sheetTitle };
}

export async function flushPendingSyncQueue(
  config: GoogleSheetsConfig,
  token: string | null
): Promise<{ synced: number; remaining: number }> {
  const queue = getPendingQueue();
  if (queue.length === 0) return { synced: 0, remaining: 0 };

  const canUseOAuth = Boolean(token && config.spreadsheetId);
  const canUseBridge = isValidAppsScriptBridgeUrl(config.appsScriptBridgeUrl || '');
  if (!canUseOAuth && !canUseBridge) {
    return { synced: 0, remaining: queue.length };
  }

  let synced = 0;
  for (const item of queue) {
    try {
      if (canUseOAuth && token) {
        await upsertRecordToSheet(item.category, item.record, config, token);
      } else if (canUseBridge) {
        await pushRecordViaAppsScriptBridge(item.category, item.record, config);
      }
      removePendingSync(item.id);
      synced += 1;
    } catch (err) {
      console.warn('Failed to flush pending sync item:', item.id, err);
    }
  }

  return { synced, remaining: getPendingQueue().length };
}
