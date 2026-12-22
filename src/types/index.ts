export type MeterCategory =
  | 'water_weekly'
  | 'water_daily_special'
  | 'electricity_postpaid'
  | 'electricity_prepaid';

export interface MeterDefinition {
  id: string;
  name: string;
  category: MeterCategory;
  meterNumber?: string;
  location: string;
  unit: string; // m³ or kWh
  schedule: 'Monday Weekly' | 'Daily (Day/Night)' | 'On Token Purchase';
  notes?: string;
  targetBaselineConsumption?: number; // expected weekly or daily average
}

export interface WaterWeeklyReading {
  id: string;
  meterId: string;
  date: string; // YYYY-MM-DD (End Date)
  startDate?: string; // e.g. "5 Jan 2026"
  endDate?: string; // e.g. "2 Feb 2026"
  displayPeriod?: string;
  previousReading: number; // START m3
  endReading: number; // END m3
  consumption: number; // calculated: end - previous
  isRollover?: boolean;
  photoUrl?: string;
  notes?: string;
  createdAt: number;
  updatedAt?: number;
}

export interface WaterDailyReading {
  id: string;
  meterId: string; // TTA or WRA
  date: string; // YYYY-MM-DD
  displayDate?: string; // e.g., "02/10/2026"
  startTime: string; // e.g., "09:00:00"
  endTime: string; // e.g., "18:00:00"
  startReading: number;
  midReading?: number; // reading at changeover (evening)
  endReading: number; // reading at end of shift / next morning
  dayConsumption: number; // calculated or recorded Day Consumption
  nightConsumption: number; // calculated or recorded Night Consumption
  totalConsumption: number; // calculated 24hrs Total
  runningTotal?: number; // cumulative Running Total
  startPhotoUrl?: string;
  endPhotoUrl?: string;
  notes?: string;
  createdAt: number;
  updatedAt?: number;
}

export interface ElectricityPostpaidReading {
  id: string;
  meterId: string;
  date: string; // YYYY-MM-DD
  previousReading: number;
  endReading: number;
  consumption: number; // calculated: end - previous
  tariffRateKsh: number; // e.g., 28.50 KSh/kWh
  billAmountKsh: number; // calculated or invoiced
  isRollover?: boolean;
  photoUrl?: string;
  notes?: string;
  createdAt: number;
  updatedAt?: number;
}

export interface ElectricityPrepaidToken {
  id: string;
  meterId: string;
  date: string; // YYYY-MM-DD
  tokenNumber: string; // 20 digits e.g. 5440-3973-8341-2948-1294
  tokenUnitsKwh: number;
  grossAmountKsh: number; // Total paid
  netTokenAmountKsh: number; // Amount allocated to tokens after levies/taxes
  effectiveRateKshPerKwh: number; // gross / units
  receiptPhotoUrl?: string;
  notes?: string;
  createdAt: number;
  updatedAt?: number;
}

export interface AnomalyAlert {
  id: string;
  meterId: string;
  meterName: string;
  category: MeterCategory;
  date: string;
  readingValue: number;
  baselineValue: number;
  percentageDiff: number;
  severity: 'low' | 'medium' | 'high';
  message: string;
}

export interface WeeklyComparison {
  period: string; // e.g. "Week 43" or "2026-W43"
  waterConsumptionM3: number;
  electricityConsumptionKwh: number;
  electricityCostKsh: number;
  waterCostKsh: number;
  totalCostKsh: number;
}

export type SpreadsheetSyncLayout =
  | 'per_meter_tabs'
  | 'category_stacked_tables'
  | 'category_tabs';

export interface GoogleSheetsWorksheetMapping {
  water_weekly: string;
  water_daily_special: string;
  electricity_postpaid: string;
  electricity_prepaid: string;
}

export interface GoogleSheetsConfig {
  configVersion?: number;
  spreadsheetId: string;
  spreadsheetUrl?: string;
  spreadsheetTitle?: string;
  autoSyncEnabled: boolean;
  syncLayout?: SpreadsheetSyncLayout;
  summarySheetName?: string;
  includeEmptyMeters?: boolean;
  worksheets: GoogleSheetsWorksheetMapping;
  meterWorksheets?: Record<string, string>;
  appsScriptBridgeUrl?: string;
  sensoryCalendarId?: string;
  sensoryCalendarName?: string;
  ebikeCalendarId?: string;
  ebikeCalendarName?: string;
  lastSyncTimestamp?: number;
  lastSyncStatus?: 'idle' | 'success' | 'error' | 'syncing';
  lastSyncMessage?: string;
}

export interface SharedWorkspaceLinkState {
  isGoogleLinked: boolean;
  linkedAccountName?: string;
  linkedAccountPhotoUrl?: string;
  linkedAt?: number;
  linkedEmail?: string;
  spreadsheetId: string;
  spreadsheetUrl?: string;
  spreadsheetTitle?: string;
  autoSyncEnabled: boolean;
  syncLayout: SpreadsheetSyncLayout;
  summarySheetName: string;
  includeEmptyMeters: boolean;
  worksheets: GoogleSheetsWorksheetMapping;
  meterWorksheets: Record<string, string>;
  appsScriptBridgeUrl?: string;
  sensoryCalendarId?: string;
  sensoryCalendarName?: string;
  ebikeCalendarId?: string;
  ebikeCalendarName?: string;
}

export interface MeterRegistryDoc extends MeterDefinition {
  isRemoved: boolean;
  isBuiltInOverride: boolean;
  createdByUid?: string;
}

export interface SyncLogEntry {
  id: string;
  timestamp: number;
  category: MeterCategory | 'all';
  action: 'insert' | 'update' | 'bulk_sync' | 'delete';
  recordId?: string;
  meterName?: string;
  status: 'success' | 'failed';
  details: string;
  targetSheet: string;
}

export interface PendingSyncItem {
  id: string;
  category: MeterCategory;
  action: 'upsert' | 'delete';
  record: any;
  queuedAt: number;
  attempts: number;
  lastError?: string;
}

export interface AppUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
}

export type WaterBillingCycleType =
  | 'monthly'
  | 'bimonthly_first_half'
  | 'bimonthly_second_half'
  | 'custom';

export interface WaterInvoiceReadingItem {
  date: string;
  label: string;
  startReading: number;
  endReading: number;
  consumption: number;
}

export interface WaterBillingInvoice {
  invoiceNumber: string;
  issueDate: string; // YYYY-MM-DD
  meterId: string;
  meterName: string;
  stationLocation: string;
  cycleType: WaterBillingCycleType;
  cycleLabel: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  openingReading: number;
  closingReading: number;
  consumptionM3: number;
  ratePerM3Ksh: number;
  totalAmountKsh: number;
  readingsCount: number;
  loggedConsumptionM3?: number;
  sourceNote?: string;
  lineItems?: WaterInvoiceReadingItem[];
}

// --- Dual-Business Operations: Sensory Garden Kenya & Limuru E-Bikes Tigoni ---

export type BusinessDivision =
  | 'utility'
  | 'sensory_garden'
  | 'limuru_ebikes'
  | 'combined_analytics';

export type ResidencyStatus = 'resident' | 'non_resident';
export type BookingResidencyType = ResidencyStatus | 'mixed';

export type BookingStatus = 'booked' | 'checked_in' | 'completed' | 'cancelled';

export type ExperiencePaymentMethod =
  | 'M-Pesa'
  | 'Cash'
  | 'Card'
  | 'Bank Transfer'
  | 'Pending';

export interface GuideProfile {
  id: string;
  name: string;
  divisions: Array<'sensory_garden' | 'limuru_ebikes'>;
  isActive: boolean;
  isDefault: boolean;
  createdByUid?: string;
}

export interface SensoryGardenBooking {
  id: string;
  clientName: string;
  clientPhone?: string;
  clientEmail?: string;
  visitDate: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  residencyStatus: BookingResidencyType;
  adultsCount: number;
  teensCount: number;
  childrenCount: number;
  residentAdultsCount?: number;
  residentTeensCount?: number;
  residentChildrenCount?: number;
  nonResidentAdultsCount?: number;
  nonResidentTeensCount?: number;
  nonResidentChildrenCount?: number;
  totalGuests: number;
  totalAmountKsh: number;
  assignedGuides: string[]; // guide names
  perGuideShareKsh: number;
  status: BookingStatus;
  paymentMethod: ExperiencePaymentMethod;
  source: 'direct' | 'ebike_combo' | 'google_calendar';
  linkedEbikeBookingId?: string;
  googleCalendarEventId?: string;
  googleCalendarId?: string;
  notes?: string;
  createdByUid?: string;
  createdAtMs: number;
}

export interface SensoryProduct {
  id: string;
  name: string;
  category: string;
  unitLabel: string;
  priceKsh: number;
  stockQty: number;
  lowStockThreshold: number;
  variants?: string[];
  variantStock?: Record<string, number>;
  notes?: string;
  isActive: boolean;
  lastRestockAt?: number;
  createdByUid?: string;
}

export interface SensoryPosSaleItem {
  productId: string;
  productName: string;
  variant?: string;
  quantity: number;
  unitPriceKsh: number;
  subtotalKsh: number;
}

export interface SensoryPosSale {
  id: string;
  saleDate: string; // YYYY-MM-DD
  customerName?: string;
  items: SensoryPosSaleItem[];
  totalAmountKsh: number;
  assignedGuides: string[];
  perGuideShareKsh: number;
  paymentMethod: 'M-Pesa' | 'Cash' | 'Card' | 'Bank Transfer';
  notes?: string;
  createdByUid?: string;
  createdAtMs: number;
}

export type EbikePackageId =
  | 'in_farm_trail'
  | 'tigoni_trail'
  | 'in_farm_sensory_combo'
  | 'couples_scenic_ride'
  | 'friends_family_tier_1'
  | 'friends_family_tier_2';

export interface EbikePackageDef {
  id: EbikePackageId;
  name: string;
  ratePerPersonKsh: number;
  durationLabel: string;
  description: string;
  includesSensoryGardenTour: boolean;
  sensoryCrossLinkPerPersonKsh?: number;
}

export interface EbikeBooking {
  id: string;
  clientName: string;
  clientPhone?: string;
  clientEmail?: string;
  rideDate: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  packageId: EbikePackageId;
  packageName: string;
  ratePerPersonKsh: number;
  participantsCount: number;
  totalAmountKsh: number;
  includesSensoryGardenTour: boolean;
  linkedSensoryBookingId?: string;
  sensoryCrossLinkShareKsh?: number;
  assignedGuides: string[];
  perGuideShareKsh: number;
  status: BookingStatus;
  paymentMethod: ExperiencePaymentMethod;
  googleCalendarEventId?: string;
  googleCalendarId?: string;
  notes?: string;
  createdByUid?: string;
  createdAtMs: number;
}

export interface GoogleCalendarInfo {
  id: string;
  summary: string;
  primary?: boolean;
  accessRole?: string;
  backgroundColor?: string;
  timeZone?: string;
}

export interface GoogleCalendarEvent {
  id: string;
  calendarId: string;
  summary: string;
  description?: string;
  location?: string;
  startIso: string;
  endIso: string;
  dateStr: string;
  startTime: string;
  endTime: string;
  htmlLink?: string;
  status?: string;
  updated?: string;
}

