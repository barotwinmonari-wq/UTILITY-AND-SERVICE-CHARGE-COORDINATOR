import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  BookingResidencyType,
  EbikeBooking,
  EbikePackageId,
  ResidencyStatus,
  SensoryGardenBooking,
  SensoryPosSale,
  SensoryProduct,
} from '../types';
import { SENSORY_GARDEN_RATES } from '../data/experiencesCatalog';

export const SENSORY_GARDEN_LOGO_URL = '/assets/aistudio/sg_logo_026b63b2.png';
export const LIMURU_EBIKES_LOGO_URL = '/assets/aistudio/logo__2__c6e2562a.png';

let cachedSensoryLogoBytes: Uint8Array | null = null;
let cachedEbikeLogoBytes: Uint8Array | null = null;

async function loadSensoryGardenLogoBytes(): Promise<Uint8Array | null> {
  if (cachedSensoryLogoBytes) return cachedSensoryLogoBytes;
  try {
    const response = await fetch(SENSORY_GARDEN_LOGO_URL);
    if (!response.ok) return null;
    const buffer = await response.arrayBuffer();
    cachedSensoryLogoBytes = new Uint8Array(buffer);
    return cachedSensoryLogoBytes;
  } catch {
    return null;
  }
}

async function loadLimuruEbikeLogoBytes(): Promise<Uint8Array | null> {
  if (cachedEbikeLogoBytes) return cachedEbikeLogoBytes;
  try {
    const response = await fetch(LIMURU_EBIKES_LOGO_URL);
    if (!response.ok) return null;
    const buffer = await response.arrayBuffer();
    cachedEbikeLogoBytes = new Uint8Array(buffer);
    return cachedEbikeLogoBytes;
  } catch {
    return null;
  }
}

export function formatKsh(amount: number): string {
  const rounded = Math.round((amount + Number.EPSILON) * 100) / 100;
  return `KSH ${rounded.toLocaleString('en-KE', {
    minimumFractionDigits: Number.isInteger(rounded) ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

export function calculateSensoryTourFee(
  residencyStatus: ResidencyStatus,
  adultsCount: number,
  teensCount: number,
  childrenCount: number
) {
  const rates = SENSORY_GARDEN_RATES[residencyStatus];
  const adults = Math.max(0, Math.floor(adultsCount || 0));
  const teens = Math.max(0, Math.floor(teensCount || 0));
  const children = Math.max(0, Math.floor(childrenCount || 0));

  const adultSubtotal = adults * rates.adult;
  const teenSubtotal = teens * rates.teen;
  const childSubtotal = children * rates.child;
  const totalAmountKsh = adultSubtotal + teenSubtotal + childSubtotal;
  const totalGuests = adults + teens + children;

  return {
    rates,
    adults,
    teens,
    children,
    adultSubtotal,
    teenSubtotal,
    childSubtotal,
    totalGuests,
    totalAmountKsh,
  };
}

export function calculateSensoryGroupFee(params: {
  mode: BookingResidencyType;
  residentAdults: number;
  residentTeens: number;
  residentChildren: number;
  nonResidentAdults: number;
  nonResidentTeens: number;
  nonResidentChildren: number;
}) {
  const res = calculateSensoryTourFee(
    'resident',
    params.mode === 'non_resident' ? 0 : params.residentAdults,
    params.mode === 'non_resident' ? 0 : params.residentTeens,
    params.mode === 'non_resident' ? 0 : params.residentChildren
  );
  const nonRes = calculateSensoryTourFee(
    'non_resident',
    params.mode === 'resident' ? 0 : params.nonResidentAdults,
    params.mode === 'resident' ? 0 : params.nonResidentTeens,
    params.mode === 'resident' ? 0 : params.nonResidentChildren
  );

  const effectiveResidencyStatus: BookingResidencyType =
    res.totalGuests > 0 && nonRes.totalGuests > 0
      ? 'mixed'
      : nonRes.totalGuests > 0
        ? 'non_resident'
        : res.totalGuests > 0
          ? 'resident'
          : params.mode;

  const totalGuests = res.totalGuests + nonRes.totalGuests;
  const totalAmountKsh = res.totalAmountKsh + nonRes.totalAmountKsh;

  return {
    effectiveResidencyStatus,
    res,
    nonRes,
    totalAdults: res.adults + nonRes.adults,
    totalTeens: res.teens + nonRes.teens,
    totalChildren: res.children + nonRes.children,
    totalGuests,
    totalAmountKsh,
  };
}

export function formatSensoryResidencySummary(
  booking: Pick<
    SensoryGardenBooking,
    | 'residencyStatus'
    | 'adultsCount'
    | 'teensCount'
    | 'childrenCount'
    | 'residentAdultsCount'
    | 'residentTeensCount'
    | 'residentChildrenCount'
    | 'nonResidentAdultsCount'
    | 'nonResidentTeensCount'
    | 'nonResidentChildrenCount'
  >
): { label: string; detail: string } {
  if (booking.residencyStatus === 'mixed') {
    const rA = booking.residentAdultsCount ?? 0;
    const rT = booking.residentTeensCount ?? 0;
    const rC = booking.residentChildrenCount ?? 0;
    const nA = booking.nonResidentAdultsCount ?? 0;
    const nT = booking.nonResidentTeensCount ?? 0;
    const nC = booking.nonResidentChildrenCount ?? 0;
    const rTotal = rA + rT + rC;
    const nTotal = nA + nT + nC;
    return {
      label: `Mixed (${rTotal} Res + ${nTotal} Non-Res)`,
      detail: `Res: ${rA}A/${rT}T/${rC}C · Non-Res: ${nA}A/${nT}T/${nC}C`,
    };
  }
  return {
    label: booking.residencyStatus === 'resident' ? 'Resident' : 'Non-Resident',
    detail: `${booking.adultsCount}A / ${booking.teensCount}T / ${booking.childrenCount}C`,
  };
}

export function calculatePerGuideShare(
  totalAmountKsh: number,
  assignedGuides: string[]
): number {
  if (!assignedGuides || assignedGuides.length === 0) return 0;
  return Math.round((totalAmountKsh / assignedGuides.length) * 100) / 100;
}

export const EBIKE_STANDARD_GUIDE_PAY_KSH = 250;
export const EBIKE_TIGONI_SENIOR_GUIDE_PAY_KSH = 500;
export const EBIKE_TIGONI_PREMIUM_GUIDES = ['okoth', 'monari'] as const;

export function isEbikeTigoniPremiumGuide(guideName: string): boolean {
  const normalized = guideName.trim().toLowerCase();
  return (EBIKE_TIGONI_PREMIUM_GUIDES as readonly string[]).includes(normalized);
}

/**
 * Limuru E-Bikes per-ride guide payout rule:
 * - Standard: KSH 250 per ride for all guides on all rides.
 * - Okoth & Monari: KSH 250 on In-Farm Trail (and other non-Tigoni packages),
 *   KSH 500 on Tigoni Trail.
 */
export function calculateEbikeGuidePayoutKsh(
  guideName: string,
  packageId: EbikePackageId
): number {
  if (packageId === 'tigoni_trail' && isEbikeTigoniPremiumGuide(guideName)) {
    return EBIKE_TIGONI_SENIOR_GUIDE_PAY_KSH;
  }
  return EBIKE_STANDARD_GUIDE_PAY_KSH;
}

export function calculateEbikeBookingGuidePayouts(
  assignedGuides: string[],
  packageId: EbikePackageId
): { payouts: Array<{ guideName: string; amountKsh: number }>; totalPayKsh: number } {
  const payouts = assignedGuides.map((guideName) => ({
    guideName,
    amountKsh: calculateEbikeGuidePayoutKsh(guideName, packageId),
  }));
  const totalPayKsh = payouts.reduce((acc, p) => acc + p.amountKsh, 0);
  return { payouts, totalPayKsh };
}

export interface SunFriWeekInfo {
  weekKey: string; // YYYY-MM-DD of Sunday start
  sundayDate: string; // YYYY-MM-DD
  fridayDate: string; // YYYY-MM-DD
  label: string; // e.g. "Sun 13 Dec – Fri 18 Dec 2026"
  isSaturday: boolean;
}

function parseYmdUtc(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y || 2026, (m || 1) - 1, d || 1));
}

function formatYmdUtc(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatShortDate(date: Date): string {
  return date.toLocaleDateString('en-KE', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
}

export interface SunSatWeekInfo {
  weekKey: string; // YYYY-MM-DD of Sunday start
  sundayDate: string; // YYYY-MM-DD
  saturdayDate: string; // YYYY-MM-DD
  label: string; // e.g. "Sun 13 Dec – Sat 19 Dec 2026"
}

export type ReportingWeekInfo = SunFriWeekInfo | SunSatWeekInfo;

/**
 * Sunday-to-Friday Reporting Cycle Helper (Limuru E-Bikes):
 * - Sunday (0) through Friday (5) fall into the Sun–Fri reporting week starting that Sunday.
 * - Saturday (6) is flagged `isSaturday: true` and grouped with the preceding Sunday's cycle
 *   as a weekend extension (while labeled clearly so Sun–Fri vs Sat stays transparent).
 */
export function getSundayToFridayWeekInfo(dateStr: string): SunFriWeekInfo {
  const d = parseYmdUtc(dateStr);
  const dow = d.getUTCDay(); // 0 = Sun, 1 = Mon, ..., 5 = Fri, 6 = Sat
  const isSaturday = dow === 6;

  const sunday = new Date(d);
  sunday.setUTCDate(d.getUTCDate() - dow);

  const friday = new Date(sunday);
  friday.setUTCDate(sunday.getUTCDate() + 5);

  const sundayStr = formatYmdUtc(sunday);
  const fridayStr = formatYmdUtc(friday);
  const year = friday.getUTCFullYear();

  return {
    weekKey: sundayStr,
    sundayDate: sundayStr,
    fridayDate: fridayStr,
    label: `Sun ${formatShortDate(sunday)} – Fri ${formatShortDate(friday)}, ${year}`,
    isSaturday,
  };
}

/**
 * Sunday-to-Saturday Reporting Cycle Helper (Sensory Garden Kenya):
 * - Weeks begin on Sunday (0) and end on Saturday (6), inclusive of all 7 days.
 */
export function getSundayToSaturdayWeekInfo(dateStr: string): SunSatWeekInfo {
  const d = parseYmdUtc(dateStr);
  const dow = d.getUTCDay(); // 0 = Sun, ..., 6 = Sat

  const sunday = new Date(d);
  sunday.setUTCDate(d.getUTCDate() - dow);

  const saturday = new Date(sunday);
  saturday.setUTCDate(sunday.getUTCDate() + 6);

  const sundayStr = formatYmdUtc(sunday);
  const saturdayStr = formatYmdUtc(saturday);
  const year = saturday.getUTCFullYear();

  return {
    weekKey: sundayStr,
    sundayDate: sundayStr,
    saturdayDate: saturdayStr,
    label: `Sun ${formatShortDate(sunday)} – Sat ${formatShortDate(saturday)}, ${year}`,
  };
}

export interface GuideAttributionRow {
  guideName: string;
  sensoryTourSoloKsh: number;
  sensoryTourSplitKsh: number;
  posSalesKsh: number;
  ebikeSoloKsh: number;
  ebikeSplitKsh: number;
  ebikeRideCount: number;
  ebikeGuidePayKsh: number;
  totalAttributedKsh: number;
  tourAndSaleCount: number;
  splitCount: number;
}

export function computeGuidePerformance(
  guideNames: string[],
  sgBookings: SensoryGardenBooking[],
  posSales: SensoryPosSale[],
  ebikeBookings: EbikeBooking[],
  options?: { weekKey?: string; strictSunToFriOnly?: boolean }
): GuideAttributionRow[] {
  const map = new Map<string, GuideAttributionRow>();

  const ensureGuide = (name: string): GuideAttributionRow => {
    const existing = map.get(name);
    if (existing) return existing;
    const row: GuideAttributionRow = {
      guideName: name,
      sensoryTourSoloKsh: 0,
      sensoryTourSplitKsh: 0,
      posSalesKsh: 0,
      ebikeSoloKsh: 0,
      ebikeSplitKsh: 0,
      ebikeRideCount: 0,
      ebikeGuidePayKsh: 0,
      totalAttributedKsh: 0,
      tourAndSaleCount: 0,
      splitCount: 0,
    };
    map.set(name, row);
    return row;
  };

  guideNames.forEach((n) => ensureGuide(n));

  const matchesPeriod = (dateStr: string) => {
    const info = getSundayToFridayWeekInfo(dateStr);
    if (options?.strictSunToFriOnly && info.isSaturday) return false;
    if (options?.weekKey && info.weekKey !== options.weekKey) return false;
    return true;
  };

  // Sensory Garden direct & calendar bookings (avoid double-counting ebike_combo here since ebikeBookings attributes the full combo sale)
  sgBookings
    .filter(
      (b) =>
        b.status !== 'cancelled' &&
        b.source !== 'ebike_combo' &&
        matchesPeriod(b.visitDate)
    )
    .forEach((b) => {
      const guides = b.assignedGuides;
      if (!guides.length) return;
      const share = calculatePerGuideShare(b.totalAmountKsh, guides);
      const isSplit = guides.length > 1;
      guides.forEach((g) => {
        const row = ensureGuide(g);
        if (isSplit) {
          row.sensoryTourSplitKsh += share;
          row.splitCount += 1;
        } else {
          row.sensoryTourSoloKsh += share;
        }
        row.totalAttributedKsh += share;
        row.tourAndSaleCount += 1;
      });
    });

  // POS sales
  posSales
    .filter((s) => matchesPeriod(s.saleDate))
    .forEach((s) => {
      const guides = s.assignedGuides;
      if (!guides.length) return;
      const share = calculatePerGuideShare(s.totalAmountKsh, guides);
      const isSplit = guides.length > 1;
      guides.forEach((g) => {
        const row = ensureGuide(g);
        row.posSalesKsh += share;
        if (isSplit) row.splitCount += 1;
        row.totalAttributedKsh += share;
        row.tourAndSaleCount += 1;
      });
    });

  // Limuru E-Bikes bookings
  ebikeBookings
    .filter((b) => b.status !== 'cancelled' && matchesPeriod(b.rideDate))
    .forEach((b) => {
      const guides = b.assignedGuides;
      if (!guides.length) return;
      const share = calculatePerGuideShare(b.totalAmountKsh, guides);
      const isSplit = guides.length > 1;
      guides.forEach((g) => {
        const row = ensureGuide(g);
        if (isSplit) {
          row.ebikeSplitKsh += share;
          row.splitCount += 1;
        } else {
          row.ebikeSoloKsh += share;
        }
        row.ebikeRideCount += 1;
        row.ebikeGuidePayKsh += calculateEbikeGuidePayoutKsh(g, b.packageId);
        row.totalAttributedKsh += share;
        row.tourAndSaleCount += 1;
      });
    });

  return Array.from(map.values()).sort(
    (a, b) => b.totalAttributedKsh - a.totalAttributedKsh
  );
}

export function getAvailableSunFriWeeks(
  sgBookings: SensoryGardenBooking[],
  posSales: SensoryPosSale[],
  ebikeBookings: EbikeBooking[]
): SunFriWeekInfo[] {
  const byKey = new Map<string, SunFriWeekInfo>();
  const currentInfo = getSundayToFridayWeekInfo(
    new Date().toISOString().split('T')[0]
  );
  byKey.set(currentInfo.weekKey, currentInfo);

  const addDate = (d: string) => {
    if (!d) return;
    const info = getSundayToFridayWeekInfo(d);
    byKey.set(info.weekKey, info);
  };

  sgBookings.forEach((b) => addDate(b.visitDate));
  posSales.forEach((s) => addDate(s.saleDate));
  ebikeBookings.forEach((b) => addDate(b.rideDate));

  return Array.from(byKey.values()).sort((a, b) =>
    b.weekKey.localeCompare(a.weekKey)
  );
}

export function getAvailableSunSatWeeks(
  sgBookings: SensoryGardenBooking[],
  posSales: SensoryPosSale[],
  ebikeBookings: EbikeBooking[]
): SunSatWeekInfo[] {
  const byKey = new Map<string, SunSatWeekInfo>();
  const currentInfo = getSundayToSaturdayWeekInfo(
    new Date().toISOString().split('T')[0]
  );
  byKey.set(currentInfo.weekKey, currentInfo);

  const addDate = (d: string) => {
    if (!d) return;
    const info = getSundayToSaturdayWeekInfo(d);
    byKey.set(info.weekKey, info);
  };

  sgBookings.forEach((b) => addDate(b.visitDate));
  posSales.forEach((s) => addDate(s.saleDate));
  ebikeBookings.forEach((b) => addDate(b.rideDate));

  return Array.from(byKey.values()).sort((a, b) =>
    b.weekKey.localeCompare(a.weekKey)
  );
}

export function getStockLevelStatus(product: SensoryProduct): 'out' | 'low' | 'healthy' {
  if (product.stockQty <= 0) return 'out';
  if (product.stockQty <= product.lowStockThreshold) return 'low';
  return 'healthy';
}

export function exportWeeklyReportCsv(params: {
  weekInfo: ReportingWeekInfo;
  strictSunToFriOnly: boolean;
  weekCycle?: 'sun_fri' | 'sun_sat';
  guideRows: GuideAttributionRow[];
  sgBookings: SensoryGardenBooking[];
  posSales: SensoryPosSale[];
  ebikeBookings: EbikeBooking[];
  products: SensoryProduct[];
}) {
  const isSunSat = params.weekCycle === 'sun_sat';
  const lines: string[] = [];
  const esc = (v: string | number) => {
    const s = String(v ?? '');
    return s.includes(',') || s.includes('"') || s.includes('\n')
      ? `"${s.replace(/"/g, '""')}"`
      : s;
  };

  lines.push(
    isSunSat
      ? `Sensory Garden Kenya - Weekly Report (${params.weekInfo.label})`
      : `Sensory Garden Kenya & Limuru E-Bikes Tigoni - Weekly Report (${params.weekInfo.label})`
  );
  lines.push(
    isSunSat
      ? 'Reporting Cycle: Sunday to Saturday (Sun-Sat)'
      : `Reporting Cycle: Sunday to Friday (${params.strictSunToFriOnly ? 'Strict Sun-Fri Only' : 'Sun-Fri + Weekend Extension'})`
  );
  lines.push('');

  lines.push('GUIDE SALES ATTRIBUTION (KSH)');
  lines.push(
    [
      'Guide Name',
      'Sensory Solo (KSH)',
      'Sensory Split Share (KSH)',
      'POS Sales Share (KSH)',
      'E-Bikes Solo (KSH)',
      'E-Bikes Split Share (KSH)',
      'E-Bike Guide Pay (KSH)',
      'Total Attributed (KSH)',
      'Assigned Tours/Sales',
      'Split Assignments',
    ]
      .map(esc)
      .join(',')
  );

  params.guideRows.forEach((g) => {
    lines.push(
      [
        g.guideName,
        g.sensoryTourSoloKsh,
        g.sensoryTourSplitKsh,
        g.posSalesKsh,
        g.ebikeSoloKsh,
        g.ebikeSplitKsh,
        g.ebikeGuidePayKsh,
        g.totalAttributedKsh,
        g.tourAndSaleCount,
        g.splitCount,
      ]
        .map(esc)
        .join(',')
    );
  });

  lines.push('');
  lines.push('SENSORY GARDEN TOUR BOOKINGS');
  lines.push(
    [
      'Date',
      'Client',
      'Residency',
      'Guests',
      'Total (KSH)',
      'Guides',
      'Per-Guide Share (KSH)',
      'Status',
      'Source',
    ]
      .map(esc)
      .join(',')
  );
  params.sgBookings.forEach((b) => {
    const resInfo = formatSensoryResidencySummary(b);
    lines.push(
      [
        b.visitDate,
        b.clientName,
        resInfo.label,
        b.totalGuests,
        b.totalAmountKsh,
        b.assignedGuides.join(' & '),
        b.perGuideShareKsh,
        b.status,
        b.source,
      ]
        .map(esc)
        .join(',')
    );
  });

  lines.push('');
  lines.push('LIMURU E-BIKES BOOKINGS');
  lines.push(
    [
      'Date',
      'Client',
      'Package',
      'Participants',
      'Total (KSH)',
      'Guides',
      'Per-Guide Share (KSH)',
      'Guide Ride Pay Total (KSH)',
      'Sensory Cross-Link',
      'Status',
    ]
      .map(esc)
      .join(',')
  );
  params.ebikeBookings.forEach((b) => {
    const ridePay = calculateEbikeBookingGuidePayouts(
      b.assignedGuides,
      b.packageId
    );
    lines.push(
      [
        b.rideDate,
        b.clientName,
        b.packageName,
        b.participantsCount,
        b.totalAmountKsh,
        b.assignedGuides.join(' & '),
        b.perGuideShareKsh,
        ridePay.totalPayKsh,
        b.includesSensoryGardenTour ? 'Yes' : 'No',
        b.status,
      ]
        .map(esc)
        .join(',')
    );
  });

  lines.push('');
  lines.push('POS PRODUCT SALES');
  lines.push(
    [
      'Date',
      'Customer',
      'Items',
      'Total (KSH)',
      'Payment',
      'Guides',
      'Per-Guide Share (KSH)',
    ]
      .map(esc)
      .join(',')
  );
  params.posSales.forEach((s) => {
    const itemsLabel = s.items
      .map(
        (i) =>
          `${i.quantity}x ${i.productName}${i.variant ? ` (${i.variant})` : ''}`
      )
      .join('; ');
    lines.push(
      [
        s.saleDate,
        s.customerName || 'Walk-in',
        itemsLabel,
        s.totalAmountKsh,
        s.paymentMethod,
        s.assignedGuides.join(' & '),
        s.perGuideShareKsh,
      ]
        .map(esc)
        .join(',')
    );
  });

  lines.push('');
  lines.push('CURRENT PRODUCT INVENTORY');
  lines.push(
    [
      'Product',
      'Category',
      'Unit Price (KSH)',
      'Current Stock',
      'Low-Stock Threshold',
      'Status',
    ]
      .map(esc)
      .join(',')
  );
  params.products.forEach((p) => {
    lines.push(
      [
        p.name,
        p.category,
        p.priceKsh,
        p.stockQty,
        p.lowStockThreshold,
        getStockLevelStatus(p),
      ]
        .map(esc)
        .join(',')
    );
  });

  const blob = new Blob([lines.join('\n')], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = isSunSat
    ? `SensoryGarden_Weekly_SunSat_${params.weekInfo.weekKey}.csv`
    : `SensoryGarden_LimuruEBikes_Weekly_${params.weekInfo.weekKey}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export async function exportWeeklyReportPdf(params: {
  weekInfo: ReportingWeekInfo;
  strictSunToFriOnly: boolean;
  weekCycle?: 'sun_fri' | 'sun_sat';
  includeSensoryLogo?: boolean;
  includeEbikeLogo?: boolean;
  guideRows: GuideAttributionRow[];
  sgBookings: SensoryGardenBooking[];
  posSales: SensoryPosSale[];
  ebikeBookings: EbikeBooking[];
  products: SensoryProduct[];
}) {
  const isSunSat = params.weekCycle === 'sun_sat';
  const shouldIncludeSensoryLogo =
    params.includeSensoryLogo ??
    (isSunSat || params.sgBookings.length > 0 || params.posSales.length > 0);
  const shouldIncludeEbikeLogo =
    Boolean(params.includeEbikeLogo) && !shouldIncludeSensoryLogo;

  const sensoryLogoBytes = shouldIncludeSensoryLogo
    ? await loadSensoryGardenLogoBytes()
    : null;
  const ebikeLogoBytes = shouldIncludeEbikeLogo
    ? await loadLimuruEbikeLogoBytes()
    : null;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const hasWhiteLogoHeader = Boolean(
    (shouldIncludeSensoryLogo && sensoryLogoBytes) ||
      (shouldIncludeEbikeLogo && ebikeLogoBytes)
  );

  if (shouldIncludeSensoryLogo && sensoryLogoBytes) {
    // Clean white header so the 500x500 RGB PNG logo renders at original unaltered quality
    doc.setFillColor(255, 255, 255);
    doc.rect(0, 0, pageWidth, 35, 'F');
    doc.addImage(sensoryLogoBytes, 'PNG', 12, 3, 29, 29, 'sg_logo', 'NONE');

    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14.5);
    doc.text(
      isSunSat
        ? 'Sensory Garden Kenya'
        : 'Sensory Garden Kenya & Limuru E-Bikes Tigoni',
      45,
      14
    );
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(51, 65, 85);
    doc.text(
      `Weekly Revenue, Guide Sales & Inventory Report · ${params.weekInfo.label}`,
      45,
      20.5
    );
    doc.setFontSize(8.2);
    doc.setTextColor(100, 116, 139);
    doc.text(
      isSunSat
        ? 'Cycle: Sunday – Saturday (Sun–Sat) · Currency: Kenyan Shillings (KSH)'
        : `Cycle: Sunday – Friday (${params.strictSunToFriOnly ? 'Strict Sun–Fri' : 'Sun–Fri + Weekend'}) · Currency: Kenyan Shillings (KSH)`,
      45,
      26.5
    );
    doc.setFillColor(21, 128, 61);
    doc.rect(0, 35, pageWidth, 1.3, 'F');
  } else if (shouldIncludeEbikeLogo && ebikeLogoBytes) {
    // Clean white header so the 500x500 RGBA PNG badge renders at original unaltered quality
    doc.setFillColor(255, 255, 255);
    doc.rect(0, 0, pageWidth, 35, 'F');
    doc.addImage(ebikeLogoBytes, 'PNG', 12, 3, 29, 29, 'ebike_logo', 'NONE');

    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14.5);
    doc.text('Limuru E-Bikes Tigoni', 45, 14);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(51, 65, 85);
    doc.text(
      `Weekly Revenue & Guide Sales Report · ${params.weekInfo.label}`,
      45,
      20.5
    );
    doc.setFontSize(8.2);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Cycle: Sunday – Friday (${params.strictSunToFriOnly ? 'Strict Sun–Fri' : 'Sun–Fri + Weekend'}) · Currency: Kenyan Shillings (KSH)`,
      45,
      26.5
    );
    doc.setFillColor(217, 119, 6);
    doc.rect(0, 35, pageWidth, 1.3, 'F');
  } else {
    doc.setFillColor(15, 23, 42);
    doc.rect(0, 0, pageWidth, 32, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(15);
    doc.text(
      isSunSat
        ? 'Sensory Garden Kenya'
        : shouldIncludeEbikeLogo
          ? 'Limuru E-Bikes Tigoni'
          : 'Sensory Garden Kenya & Limuru E-Bikes Tigoni',
      14,
      14
    );
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.text(
      `Weekly Revenue, Guide Sales & Inventory Report · ${params.weekInfo.label}`,
      14,
      21
    );
    doc.text(
      isSunSat
        ? 'Cycle: Sunday – Saturday (Sun–Sat) · Currency: Kenyan Shillings (KSH)'
        : `Cycle: Sunday – Friday (${params.strictSunToFriOnly ? 'Strict Sun–Fri' : 'Sun–Fri + Weekend'}) · Currency: Kenyan Shillings (KSH)`,
      14,
      26.5
    );
  }

  const sensoryTourTotal = params.sgBookings
    .filter((b) => b.status !== 'cancelled' && b.source !== 'ebike_combo')
    .reduce((acc, b) => acc + b.totalAmountKsh, 0);
  const posTotal = params.posSales.reduce(
    (acc, s) => acc + s.totalAmountKsh,
    0
  );
  const ebikeTotal = params.ebikeBookings
    .filter((b) => b.status !== 'cancelled')
    .reduce((acc, b) => acc + b.totalAmountKsh, 0);
  const comboCrossLinked = params.ebikeBookings
    .filter((b) => b.status !== 'cancelled' && b.includesSensoryGardenTour)
    .reduce((acc, b) => acc + (b.sensoryCrossLinkShareKsh || 0), 0);
  const combinedTotal = sensoryTourTotal + posTotal + ebikeTotal;

  const section1Y = hasWhiteLogoHeader ? 45 : 42;
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('1. Weekly Financial Summary (KSH)', 14, section1Y);

  autoTable(doc, {
    startY: section1Y + 3,
    head: [['Revenue Stream', 'Transactions / Guests', 'Total (KSH)']],
    body: [
      [
        'Sensory Garden Farm Tours (Direct)',
        `${params.sgBookings.filter((b) => b.status !== 'cancelled' && b.source !== 'ebike_combo').length} bookings`,
        formatKsh(sensoryTourTotal),
      ],
      [
        'Sensory Garden Product POS Sales',
        `${params.posSales.length} receipts`,
        formatKsh(posTotal),
      ],
      [
        'Limuru E-Bikes Tigoni Packages',
        `${params.ebikeBookings.filter((b) => b.status !== 'cancelled').length} bookings`,
        formatKsh(ebikeTotal),
      ],
      [
        '  • Of which Combo Sensory Garden Cross-Link Share',
        `${params.ebikeBookings.filter((b) => b.status !== 'cancelled' && b.includesSensoryGardenTour).length} combo rides`,
        formatKsh(comboCrossLinked),
      ],
      ['Combined Net Revenue (De-duplicated)', 'All Streams', formatKsh(combinedTotal)],
    ],
    theme: 'grid',
    headStyles: { fillColor: [22, 101, 52], textColor: 255, fontSize: 9 },
    styles: { fontSize: 8.5 },
  });

  const afterSummaryY = (doc as any).lastAutoTable.finalY + 8;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(
    isSunSat
      ? '2. Tour Guide Weekly Sales Attribution (Sun–Sat)'
      : '2. Tour Guide Weekly Sales Attribution (Sun–Fri)',
    14,
    afterSummaryY
  );

  autoTable(doc, {
    startY: afterSummaryY + 3,
    head: [
      [
        'Guide',
        'Sensory Solo',
        'Sensory Split',
        'POS Sales',
        'E-Bikes Sales',
        'Guide Pay',
        'Total Sales',
      ],
    ],
    body: params.guideRows.map((g) => [
      g.guideName,
      formatKsh(g.sensoryTourSoloKsh),
      formatKsh(g.sensoryTourSplitKsh),
      formatKsh(g.posSalesKsh),
      formatKsh(g.ebikeSoloKsh + g.ebikeSplitKsh),
      formatKsh(g.ebikeGuidePayKsh),
      formatKsh(g.totalAttributedKsh),
    ]),
    theme: 'striped',
    headStyles: { fillColor: [30, 41, 59], textColor: 255, fontSize: 8 },
    styles: { fontSize: 7.5 },
  });

  doc.addPage();
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('3. Sensory Garden Product Inventory Snapshot', 14, 18);

  autoTable(doc, {
    startY: 22,
    head: [['Product', 'Category', 'Unit Price', 'Stock On Hand', 'Alert Status']],
    body: params.products.map((p) => {
      const status = getStockLevelStatus(p);
      return [
        p.name,
        p.category,
        formatKsh(p.priceKsh),
        `${p.stockQty} ${p.unitLabel}`,
        status === 'out' ? 'OUT OF STOCK' : status === 'low' ? 'LOW STOCK' : 'In Stock',
      ];
    }),
    theme: 'grid',
    headStyles: { fillColor: [22, 101, 52], textColor: 255, fontSize: 8.5 },
    styles: { fontSize: 8 },
  });

  doc.save(
    isSunSat
      ? `SensoryGarden_Weekly_SunSat_${params.weekInfo.weekKey}.pdf`
      : shouldIncludeEbikeLogo
        ? `LimuruEBikes_Weekly_SunFri_${params.weekInfo.weekKey}.pdf`
        : `SensoryGarden_LimuruEBikes_Report_${params.weekInfo.weekKey}.pdf`
  );
}

// --- Sensory Garden Kenya: Sun–Sat Guide Sales Report (CSV & PDF) ---

export interface SensoryGuideLeaderboardRow {
  rank: number;
  guideName: string;
  sensorySoloKsh: number;
  sensorySplitKsh: number;
  posSoloKsh: number;
  posSplitKsh: number;
  posTotalKsh: number;
  assignedCount: number;
  splitCount: number;
  revenueSharePct: number;
  totalAttributedKsh: number;
  payoutBasisKsh: number;
}

export interface SensoryTopProductRow {
  rank: number;
  productName: string;
  variant: string;
  category: string;
  unitsSold: number;
  avgUnitPriceKsh: number;
  sharePct: number;
  revenueKsh: number;
}

export interface SensoryPaymentMethodRow {
  paymentMethod: string;
  tourBookingsCount: number;
  posReceiptsCount: number;
  totalTransactions: number;
  sharePct: number;
  totalKsh: number;
}

export interface SensoryItemizedSaleRow {
  date: string;
  type: 'Farm Tour' | 'POS Sale';
  referenceId: string;
  clientOrCustomer: string;
  details: string;
  guidesAssigned: string;
  splitType: string;
  perGuideShareKsh: number;
  paymentMethod: string;
  status: string;
  totalKsh: number;
}

export interface SensoryGuideSalesReportData {
  weekInfo: SunSatWeekInfo;
  generatedAtIso: string;
  currency: 'KSH';
  kpis: {
    totalRevenueKsh: number;
    directTourRevenueKsh: number;
    directTourCount: number;
    directTourGuests: number;
    posRevenueKsh: number;
    posReceiptsCount: number;
    posUnitsSold: number;
    comboCrossLinkKsh: number;
    comboCrossLinkCount: number;
    comboCrossLinkGuests: number;
    cancelledToursCount: number;
    avgTransactionKsh: number;
    activeGuidesCount: number;
    totalGuideAssignments: number;
    totalSplitAssignments: number;
    totalAttributedPayoutKsh: number;
  };
  leaderboard: SensoryGuideLeaderboardRow[];
  topProducts: SensoryTopProductRow[];
  paymentMethods: SensoryPaymentMethodRow[];
  itemizedSales: SensoryItemizedSaleRow[];
}

export function buildSensoryGuideSalesReport(params: {
  weekInfo: SunSatWeekInfo;
  guideNames: string[];
  sgBookings: SensoryGardenBooking[];
  posSales: SensoryPosSale[];
  products: SensoryProduct[];
}): SensoryGuideSalesReportData {
  const { weekInfo, guideNames, sgBookings, posSales, products } = params;
  const weekKey = weekInfo.weekKey;

  const inWeek = (dateStr: string) =>
    !!dateStr && getSundayToSaturdayWeekInfo(dateStr).weekKey === weekKey;

  const weekBookingsAll = sgBookings.filter((b) => inWeek(b.visitDate));
  const cancelledToursCount = weekBookingsAll.filter(
    (b) => b.status === 'cancelled'
  ).length;
  const weekBookingsActive = weekBookingsAll.filter(
    (b) => b.status !== 'cancelled'
  );
  const directTours = weekBookingsActive.filter(
    (b) => b.source !== 'ebike_combo'
  );
  const comboCrossLinks = weekBookingsActive.filter(
    (b) => b.source === 'ebike_combo'
  );
  const weekPosSales = posSales.filter((s) => inWeek(s.saleDate));

  const directTourRevenueKsh = directTours.reduce(
    (acc, b) => acc + b.totalAmountKsh,
    0
  );
  const directTourGuests = directTours.reduce(
    (acc, b) => acc + (b.totalGuests || 0),
    0
  );
  const posRevenueKsh = weekPosSales.reduce(
    (acc, s) => acc + s.totalAmountKsh,
    0
  );
  const posUnitsSold = weekPosSales.reduce(
    (acc, s) => acc + s.items.reduce((sum, it) => sum + it.quantity, 0),
    0
  );
  const comboCrossLinkKsh = comboCrossLinks.reduce(
    (acc, b) => acc + b.totalAmountKsh,
    0
  );
  const comboCrossLinkGuests = comboCrossLinks.reduce(
    (acc, b) => acc + (b.totalGuests || 0),
    0
  );

  const totalRevenueKsh = directTourRevenueKsh + posRevenueKsh;
  const totalTxCount = directTours.length + weekPosSales.length;
  const avgTransactionKsh =
    totalTxCount > 0 ? Math.round((totalRevenueKsh / totalTxCount) * 100) / 100 : 0;

  // --- Guide Leaderboard (with solo vs split attribution & payout basis) ---
  const guideMap = new Map<
    string,
    {
      guideName: string;
      sensorySoloKsh: number;
      sensorySplitKsh: number;
      posSoloKsh: number;
      posSplitKsh: number;
      assignedCount: number;
      splitCount: number;
    }
  >();

  const ensureGuide = (name: string) => {
    const existing = guideMap.get(name);
    if (existing) return existing;
    const row = {
      guideName: name,
      sensorySoloKsh: 0,
      sensorySplitKsh: 0,
      posSoloKsh: 0,
      posSplitKsh: 0,
      assignedCount: 0,
      splitCount: 0,
    };
    guideMap.set(name, row);
    return row;
  };

  guideNames.forEach((n) => ensureGuide(n));

  directTours.forEach((b) => {
    if (!b.assignedGuides.length) return;
    const share = calculatePerGuideShare(b.totalAmountKsh, b.assignedGuides);
    const isSplit = b.assignedGuides.length > 1;
    b.assignedGuides.forEach((g) => {
      const row = ensureGuide(g);
      if (isSplit) {
        row.sensorySplitKsh += share;
        row.splitCount += 1;
      } else {
        row.sensorySoloKsh += share;
      }
      row.assignedCount += 1;
    });
  });

  weekPosSales.forEach((s) => {
    if (!s.assignedGuides.length) return;
    const share = calculatePerGuideShare(s.totalAmountKsh, s.assignedGuides);
    const isSplit = s.assignedGuides.length > 1;
    s.assignedGuides.forEach((g) => {
      const row = ensureGuide(g);
      if (isSplit) {
        row.posSplitKsh += share;
        row.splitCount += 1;
      } else {
        row.posSoloKsh += share;
      }
      row.assignedCount += 1;
    });
  });

  const rawLeaderboard = Array.from(guideMap.values())
    .map((r) => {
      const posTotalKsh = r.posSoloKsh + r.posSplitKsh;
      const totalAttributedKsh =
        r.sensorySoloKsh + r.sensorySplitKsh + posTotalKsh;
      return {
        ...r,
        posTotalKsh,
        totalAttributedKsh: Math.round(totalAttributedKsh * 100) / 100,
        payoutBasisKsh: Math.round(totalAttributedKsh * 100) / 100,
      };
    })
    .sort((a, b) =>
      b.totalAttributedKsh !== a.totalAttributedKsh
        ? b.totalAttributedKsh - a.totalAttributedKsh
        : b.assignedCount - a.assignedCount ||
          a.guideName.localeCompare(b.guideName)
    );

  const totalAttributedPayoutKsh = rawLeaderboard.reduce(
    (acc, r) => acc + r.totalAttributedKsh,
    0
  );

  const leaderboard: SensoryGuideLeaderboardRow[] = rawLeaderboard.map(
    (r, idx) => ({
      rank: idx + 1,
      guideName: r.guideName,
      sensorySoloKsh: Math.round(r.sensorySoloKsh * 100) / 100,
      sensorySplitKsh: Math.round(r.sensorySplitKsh * 100) / 100,
      posSoloKsh: Math.round(r.posSoloKsh * 100) / 100,
      posSplitKsh: Math.round(r.posSplitKsh * 100) / 100,
      posTotalKsh: Math.round(r.posTotalKsh * 100) / 100,
      assignedCount: r.assignedCount,
      splitCount: r.splitCount,
      revenueSharePct:
        totalAttributedPayoutKsh > 0
          ? Math.round((r.totalAttributedKsh / totalAttributedPayoutKsh) * 1000) / 10
          : 0,
      totalAttributedKsh: r.totalAttributedKsh,
      payoutBasisKsh: r.payoutBasisKsh,
    })
  );

  const activeGuidesCount = leaderboard.filter(
    (g) => g.assignedCount > 0
  ).length;
  const totalGuideAssignments = leaderboard.reduce(
    (acc, g) => acc + g.assignedCount,
    0
  );
  const totalSplitAssignments = leaderboard.reduce(
    (acc, g) => acc + g.splitCount,
    0
  );

  // --- Top Products Breakdown ---
  const productCatalogMap = new Map(products.map((p) => [p.id, p]));
  const productSalesMap = new Map<
    string,
    {
      productName: string;
      variant: string;
      category: string;
      unitsSold: number;
      revenueKsh: number;
    }
  >();

  weekPosSales.forEach((sale) => {
    sale.items.forEach((item) => {
      const variant = item.variant?.trim() || 'Standard';
      const key = `${item.productId}::${variant}`;
      const catalogProd = productCatalogMap.get(item.productId);
      const existing = productSalesMap.get(key) || {
        productName: item.productName,
        variant,
        category: catalogProd?.category || 'Product',
        unitsSold: 0,
        revenueKsh: 0,
      };
      existing.unitsSold += item.quantity;
      existing.revenueKsh += item.subtotalKsh;
      productSalesMap.set(key, existing);
    });
  });

  const topProducts: SensoryTopProductRow[] = Array.from(
    productSalesMap.values()
  )
    .sort((a, b) =>
      b.revenueKsh !== a.revenueKsh
        ? b.revenueKsh - a.revenueKsh
        : b.unitsSold - a.unitsSold
    )
    .map((p, idx) => ({
      rank: idx + 1,
      productName: p.productName,
      variant: p.variant,
      category: p.category,
      unitsSold: p.unitsSold,
      avgUnitPriceKsh:
        p.unitsSold > 0 ? Math.round((p.revenueKsh / p.unitsSold) * 100) / 100 : 0,
      sharePct:
        posRevenueKsh > 0
          ? Math.round((p.revenueKsh / posRevenueKsh) * 1000) / 10
          : 0,
      revenueKsh: Math.round(p.revenueKsh * 100) / 100,
    }));

  // --- Payment Method Totals ---
  const paymentMap = new Map<
    string,
    {
      paymentMethod: string;
      tourBookingsCount: number;
      posReceiptsCount: number;
      totalKsh: number;
    }
  >();

  const ensurePayment = (method: string) => {
    const key = method || 'Unspecified';
    const existing = paymentMap.get(key);
    if (existing) return existing;
    const row = {
      paymentMethod: key,
      tourBookingsCount: 0,
      posReceiptsCount: 0,
      totalKsh: 0,
    };
    paymentMap.set(key, row);
    return row;
  };

  directTours.forEach((b) => {
    const row = ensurePayment(b.paymentMethod);
    row.tourBookingsCount += 1;
    row.totalKsh += b.totalAmountKsh;
  });

  weekPosSales.forEach((s) => {
    const row = ensurePayment(s.paymentMethod);
    row.posReceiptsCount += 1;
    row.totalKsh += s.totalAmountKsh;
  });

  const paymentMethods: SensoryPaymentMethodRow[] = Array.from(
    paymentMap.values()
  )
    .sort((a, b) => b.totalKsh - a.totalKsh)
    .map((pm) => {
      const totalTransactions = pm.tourBookingsCount + pm.posReceiptsCount;
      return {
        paymentMethod: pm.paymentMethod,
        tourBookingsCount: pm.tourBookingsCount,
        posReceiptsCount: pm.posReceiptsCount,
        totalTransactions,
        sharePct:
          totalRevenueKsh > 0
            ? Math.round((pm.totalKsh / totalRevenueKsh) * 1000) / 10
            : 0,
        totalKsh: Math.round(pm.totalKsh * 100) / 100,
      };
    });

  // --- Itemized Sales Appendix ---
  const itemizedSales: SensoryItemizedSaleRow[] = [
    ...directTours.map((b) => {
      const resInfo = formatSensoryResidencySummary(b);
      const guideCount = b.assignedGuides.length;
      return {
        date: b.visitDate,
        type: 'Farm Tour' as const,
        referenceId: b.id,
        clientOrCustomer: b.clientName,
        details: `${resInfo.label} · ${resInfo.detail} (${b.totalGuests} guest${b.totalGuests === 1 ? '' : 's'})`,
        guidesAssigned: b.assignedGuides.join(' & ') || 'Unassigned',
        splitType: guideCount > 1 ? `Split (${guideCount})` : 'Solo',
        perGuideShareKsh:
          guideCount > 0
            ? calculatePerGuideShare(b.totalAmountKsh, b.assignedGuides)
            : 0,
        paymentMethod: b.paymentMethod,
        status: b.status.replace('_', ' '),
        totalKsh: b.totalAmountKsh,
      };
    }),
    ...weekPosSales.map((s) => {
      const guideCount = s.assignedGuides.length;
      const itemsText = s.items
        .map(
          (i) =>
            `${i.quantity}x ${i.productName}${i.variant ? ` (${i.variant})` : ''}`
        )
        .join('; ');
      return {
        date: s.saleDate,
        type: 'POS Sale' as const,
        referenceId: s.id,
        clientOrCustomer: s.customerName || 'Walk-in Guest',
        details: itemsText,
        guidesAssigned: s.assignedGuides.join(' & ') || 'Unassigned',
        splitType: guideCount > 1 ? `Split (${guideCount})` : 'Solo',
        perGuideShareKsh:
          guideCount > 0
            ? calculatePerGuideShare(s.totalAmountKsh, s.assignedGuides)
            : 0,
        paymentMethod: s.paymentMethod,
        status: 'completed',
        totalKsh: s.totalAmountKsh,
      };
    }),
  ].sort((a, b) =>
    a.date !== b.date
      ? a.date.localeCompare(b.date)
      : a.type.localeCompare(b.type) ||
        a.clientOrCustomer.localeCompare(b.clientOrCustomer)
  );

  return {
    weekInfo,
    generatedAtIso: new Date().toISOString(),
    currency: 'KSH',
    kpis: {
      totalRevenueKsh: Math.round(totalRevenueKsh * 100) / 100,
      directTourRevenueKsh: Math.round(directTourRevenueKsh * 100) / 100,
      directTourCount: directTours.length,
      directTourGuests,
      posRevenueKsh: Math.round(posRevenueKsh * 100) / 100,
      posReceiptsCount: weekPosSales.length,
      posUnitsSold,
      comboCrossLinkKsh: Math.round(comboCrossLinkKsh * 100) / 100,
      comboCrossLinkCount: comboCrossLinks.length,
      comboCrossLinkGuests,
      cancelledToursCount,
      avgTransactionKsh,
      activeGuidesCount,
      totalGuideAssignments,
      totalSplitAssignments,
      totalAttributedPayoutKsh: Math.round(totalAttributedPayoutKsh * 100) / 100,
    },
    leaderboard,
    topProducts,
    paymentMethods,
    itemizedSales,
  };
}

export function exportSensoryGuideSalesCsv(report: SensoryGuideSalesReportData) {
  const esc = (v: string | number) => {
    const s = String(v ?? '');
    return s.includes(',') || s.includes('"') || s.includes('\n')
      ? `"${s.replace(/"/g, '""')}"`
      : s;
  };
  const row = (cells: Array<string | number>) => cells.map(esc).join(',');

  const lines: string[] = [];

  // 1. Period Metadata
  lines.push(row(['SENSORY GARDEN KENYA — GUIDE SALES REPORT (SUNDAY TO SATURDAY)']));
  lines.push(row(['Reporting Week', report.weekInfo.label]));
  lines.push(row(['Start Date (Sunday)', report.weekInfo.sundayDate]));
  lines.push(row(['End Date (Saturday)', report.weekInfo.saturdayDate]));
  lines.push(row(['Currency', report.currency]));
  lines.push(row(['Generated At (UTC)', report.generatedAtIso.replace('T', ' ').slice(0, 19)]));
  lines.push(
    row([
      'Attribution & Payout Basis',
      'Equal split across all guides assigned to each direct tour or POS sale. E-Bike combo cross-links tracked separately.',
    ])
  );
  lines.push('');

  // 2. KPI Totals
  lines.push(row(['KPI TOTALS']));
  lines.push(row(['Metric', 'Value', 'Notes']));
  lines.push(row(['Total Sensory Revenue (KSH)', report.kpis.totalRevenueKsh, 'Direct Farm Tours + POS Sales']));
  lines.push(row(['Direct Farm Tour Revenue (KSH)', report.kpis.directTourRevenueKsh, `${report.kpis.directTourCount} bookings / ${report.kpis.directTourGuests} guests`]));
  lines.push(row(['POS Product Sales Revenue (KSH)', report.kpis.posRevenueKsh, `${report.kpis.posReceiptsCount} receipts / ${report.kpis.posUnitsSold} units sold`]));
  lines.push(row(['E-Bike Combo Cross-Link Share (KSH)', report.kpis.comboCrossLinkKsh, `${report.kpis.comboCrossLinkCount} rides / ${report.kpis.comboCrossLinkGuests} guests (informational)`]));
  lines.push(row(['Average Transaction Value (KSH)', report.kpis.avgTransactionKsh, 'Across direct tours & POS receipts']));
  lines.push(row(['Active Guides with Sales', report.kpis.activeGuidesCount, `${report.kpis.totalGuideAssignments} total assignments`]));
  lines.push(row(['Split-Sale Assignments', report.kpis.totalSplitAssignments, 'Guide credits from shared tours/sales']));
  lines.push(row(['Total Attributed Sales / Payout Basis (KSH)', report.kpis.totalAttributedPayoutKsh, 'Sum of all guide shares']));
  lines.push(row(['Cancelled Tours Excluded', report.kpis.cancelledToursCount, 'Excluded from KPI totals & appendix']));
  lines.push('');

  // 3. Top Guides Leaderboard
  lines.push(row(['TOP GUIDES LEADERBOARD (WITH SPLIT-SALE ATTRIBUTION & PAYOUT)']));
  lines.push(
    row([
      'Rank',
      'Guide Name',
      'Sensory Solo (KSH)',
      'Sensory Split Share (KSH)',
      'POS Solo (KSH)',
      'POS Split Share (KSH)',
      'Assigned Count',
      'Split Count',
      'Share of Revenue (%)',
      'Total Attributed / Payout (KSH)',
    ])
  );
  report.leaderboard.forEach((g) => {
    lines.push(
      row([
        g.rank,
        g.guideName,
        g.sensorySoloKsh,
        g.sensorySplitKsh,
        g.posSoloKsh,
        g.posSplitKsh,
        g.assignedCount,
        g.splitCount,
        g.revenueSharePct,
        g.payoutBasisKsh,
      ])
    );
  });
  lines.push(
    row([
      '',
      'TOTAL',
      report.leaderboard.reduce((a, g) => a + g.sensorySoloKsh, 0),
      report.leaderboard.reduce((a, g) => a + g.sensorySplitKsh, 0),
      report.leaderboard.reduce((a, g) => a + g.posSoloKsh, 0),
      report.leaderboard.reduce((a, g) => a + g.posSplitKsh, 0),
      report.kpis.totalGuideAssignments,
      report.kpis.totalSplitAssignments,
      report.kpis.totalAttributedPayoutKsh > 0 ? 100 : 0,
      report.kpis.totalAttributedPayoutKsh,
    ])
  );
  lines.push('');

  // 4. Top Products Breakdown
  lines.push(row(['TOP PRODUCTS BREAKDOWN (POS)']));
  lines.push(
    row([
      'Rank',
      'Product',
      'Variant',
      'Category',
      'Units Sold',
      'Avg Unit Price (KSH)',
      'Share of POS (%)',
      'Revenue (KSH)',
    ])
  );
  if (report.topProducts.length === 0) {
    lines.push(row(['', 'No POS product sales recorded in this Sun-Sat week', '', '', 0, 0, 0, 0]));
  } else {
    report.topProducts.forEach((p) => {
      lines.push(
        row([
          p.rank,
          p.productName,
          p.variant,
          p.category,
          p.unitsSold,
          p.avgUnitPriceKsh,
          p.sharePct,
          p.revenueKsh,
        ])
      );
    });
    lines.push(
      row([
        '',
        'TOTAL',
        '',
        '',
        report.kpis.posUnitsSold,
        '',
        report.kpis.posRevenueKsh > 0 ? 100 : 0,
        report.kpis.posRevenueKsh,
      ])
    );
  }
  lines.push('');

  // 5. Payment Method Totals
  lines.push(row(['PAYMENT METHOD TOTALS']));
  lines.push(
    row([
      'Payment Method',
      'Farm Tour Bookings',
      'POS Receipts',
      'Total Transactions',
      'Share (%)',
      'Total Amount (KSH)',
    ])
  );
  if (report.paymentMethods.length === 0) {
    lines.push(row(['No transactions recorded', 0, 0, 0, 0, 0]));
  } else {
    report.paymentMethods.forEach((pm) => {
      lines.push(
        row([
          pm.paymentMethod,
          pm.tourBookingsCount,
          pm.posReceiptsCount,
          pm.totalTransactions,
          pm.sharePct,
          pm.totalKsh,
        ])
      );
    });
    lines.push(
      row([
        'TOTAL',
        report.kpis.directTourCount,
        report.kpis.posReceiptsCount,
        report.kpis.directTourCount + report.kpis.posReceiptsCount,
        report.kpis.totalRevenueKsh > 0 ? 100 : 0,
        report.kpis.totalRevenueKsh,
      ])
    );
  }
  lines.push('');

  // 6. Itemized Sales Appendix
  lines.push(row(['ITEMIZED SALES APPENDIX']));
  lines.push(
    row([
      'Date',
      'Type',
      'Reference ID',
      'Client / Customer',
      'Details',
      'Guides Assigned',
      'Split Type',
      'Per-Guide Share (KSH)',
      'Payment Method',
      'Status',
      'Total (KSH)',
    ])
  );
  if (report.itemizedSales.length === 0) {
    lines.push(row(['', 'No direct farm tour bookings or POS sales recorded in this Sun-Sat week', '', '', '', '', '', 0, '', '', 0]));
  } else {
    report.itemizedSales.forEach((item) => {
      lines.push(
        row([
          item.date,
          item.type,
          item.referenceId,
          item.clientOrCustomer,
          item.details,
          item.guidesAssigned,
          item.splitType,
          item.perGuideShareKsh,
          item.paymentMethod,
          item.status,
          item.totalKsh,
        ])
      );
    });
    lines.push(
      row([
        '',
        'TOTAL',
        '',
        `${report.itemizedSales.length} transaction(s)`,
        '',
        '',
        '',
        '',
        '',
        '',
        report.kpis.totalRevenueKsh,
      ])
    );
  }

  const blob = new Blob([lines.join('\n')], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `SensoryGarden_GuideSales_${report.weekInfo.sundayDate}_to_${report.weekInfo.saturdayDate}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export async function exportSensoryGuideSalesPdf(
  report: SensoryGuideSalesReportData
) {
  const logoBytes = await loadSensoryGardenLogoBytes();
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const generatedLabel = report.generatedAtIso.replace('T', ' ').slice(0, 16) + ' UTC';

  // Header Banner (white surface preserves original 500x500 PNG logo quality verbatim)
  if (logoBytes) {
    doc.setFillColor(255, 255, 255);
    doc.rect(0, 0, pageWidth, 35, 'F');
    doc.addImage(logoBytes, 'PNG', 12, 3, 29, 29, 'sg_logo', 'NONE');

    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14.5);
    doc.text('Sensory Garden Kenya — Guide Sales Report', 45, 13.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(51, 65, 85);
    doc.text(
      `Reporting Period: ${report.weekInfo.label} (Sunday – Saturday)`,
      45,
      20.5
    );
    doc.setFontSize(8.2);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Dates: ${report.weekInfo.sundayDate} to ${report.weekInfo.saturdayDate}  ·  Currency: Kenyan Shillings (KSH)  ·  Generated: ${generatedLabel}`,
      45,
      27
    );
    doc.setFillColor(21, 128, 61);
    doc.rect(0, 35, pageWidth, 1.3, 'F');
  } else {
    doc.setFillColor(15, 23, 42);
    doc.rect(0, 0, pageWidth, 34, 'F');
    doc.setFillColor(21, 128, 61);
    doc.rect(0, 34, pageWidth, 2, 'F');

    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(15);
    doc.text('Sensory Garden Kenya — Guide Sales Report', 14, 13.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.text(
      `Reporting Period: ${report.weekInfo.label} (Sunday – Saturday)`,
      14,
      20.5
    );
    doc.setFontSize(8.2);
    doc.setTextColor(203, 213, 225);
    doc.text(
      `Dates: ${report.weekInfo.sundayDate} to ${report.weekInfo.saturdayDate}  ·  Currency: Kenyan Shillings (KSH)  ·  Generated: ${generatedLabel}`,
      14,
      27
    );
  }

  // Section 1: KPI Totals
  let y = 45;
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('1. Period Metadata & KPI Totals (KSH)', 14, y);

  autoTable(doc, {
    startY: y + 3,
    head: [['KPI / Metric', 'Volume / Activity', 'Amount (KSH)']],
    body: [
      [
        'Total Sensory Revenue (Net)',
        `${report.kpis.directTourCount + report.kpis.posReceiptsCount} transaction(s)`,
        formatKsh(report.kpis.totalRevenueKsh),
      ],
      [
        'Direct Farm Tours',
        `${report.kpis.directTourCount} booking(s) · ${report.kpis.directTourGuests} guest(s)`,
        formatKsh(report.kpis.directTourRevenueKsh),
      ],
      [
        'POS Product Sales',
        `${report.kpis.posReceiptsCount} receipt(s) · ${report.kpis.posUnitsSold} unit(s) sold`,
        formatKsh(report.kpis.posRevenueKsh),
      ],
      [
        'E-Bike Combo Cross-Link (Informational)',
        `${report.kpis.comboCrossLinkCount} ride(s) · ${report.kpis.comboCrossLinkGuests} guest(s)`,
        formatKsh(report.kpis.comboCrossLinkKsh),
      ],
      [
        'Average Transaction Value',
        'Direct tours + POS receipts',
        formatKsh(report.kpis.avgTransactionKsh),
      ],
      [
        'Guide Attribution & Payout Basis',
        `${report.kpis.activeGuidesCount} active guide(s) · ${report.kpis.totalGuideAssignments} assigned (${report.kpis.totalSplitAssignments} split)`,
        formatKsh(report.kpis.totalAttributedPayoutKsh),
      ],
    ],
    theme: 'grid',
    headStyles: { fillColor: [21, 128, 61], textColor: 255, fontSize: 8.5 },
    styles: { fontSize: 8, cellPadding: 2.5 },
    columnStyles: { 2: { halign: 'right', fontStyle: 'bold' } },
  });

  // Section 2: Top Guides Leaderboard
  y = (doc as any).lastAutoTable.finalY + 8;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text('2. Top Guides Leaderboard (Split-Sale Attribution & Payout)', 14, y);

  autoTable(doc, {
    startY: y + 3,
    head: [
      [
        '#',
        'Guide Name',
        'Tour Solo',
        'Tour Split',
        'POS Share',
        'Assigned',
        'Splits',
        'Share %',
        'Total / Payout',
      ],
    ],
    body: [
      ...report.leaderboard.map((g) => [
        String(g.rank),
        g.guideName,
        formatKsh(g.sensorySoloKsh),
        formatKsh(g.sensorySplitKsh),
        formatKsh(g.posTotalKsh),
        String(g.assignedCount),
        String(g.splitCount),
        `${g.revenueSharePct.toFixed(1)}%`,
        formatKsh(g.payoutBasisKsh),
      ]),
    ],
    foot: [
      [
        '',
        'TOTAL',
        formatKsh(report.leaderboard.reduce((a, g) => a + g.sensorySoloKsh, 0)),
        formatKsh(report.leaderboard.reduce((a, g) => a + g.sensorySplitKsh, 0)),
        formatKsh(report.leaderboard.reduce((a, g) => a + g.posTotalKsh, 0)),
        String(report.kpis.totalGuideAssignments),
        String(report.kpis.totalSplitAssignments),
        report.kpis.totalAttributedPayoutKsh > 0 ? '100.0%' : '0.0%',
        formatKsh(report.kpis.totalAttributedPayoutKsh),
      ],
    ],
    theme: 'striped',
    headStyles: { fillColor: [30, 41, 59], textColor: 255, fontSize: 7.5 },
    footStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold', fontSize: 7.5 },
    styles: { fontSize: 7.2, cellPadding: 2 },
    columnStyles: {
      0: { halign: 'center', cellWidth: 7 },
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right' },
      6: { halign: 'right' },
      7: { halign: 'right' },
      8: { halign: 'right', fontStyle: 'bold' },
    },
  });

  // Section 3: Top Products Breakdown
  y = (doc as any).lastAutoTable.finalY + 8;
  if (y > 235) {
    doc.addPage();
    y = 18;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text('3. Top Products Breakdown (POS)', 14, y);

  autoTable(doc, {
    startY: y + 3,
    head: [['#', 'Product', 'Variant', 'Category', 'Units', 'Avg Price', 'POS %', 'Revenue']],
    body:
      report.topProducts.length === 0
        ? [['—', 'No POS product sales recorded in this Sun–Sat week.', '—', '—', '0', '—', '0.0%', formatKsh(0)]]
        : report.topProducts.map((p) => [
            String(p.rank),
            p.productName,
            p.variant,
            p.category,
            String(p.unitsSold),
            formatKsh(p.avgUnitPriceKsh),
            `${p.sharePct.toFixed(1)}%`,
            formatKsh(p.revenueKsh),
          ]),
    foot:
      report.topProducts.length > 0
        ? [['', 'TOTAL', '', '', String(report.kpis.posUnitsSold), '', '100.0%', formatKsh(report.kpis.posRevenueKsh)]]
        : undefined,
    theme: 'striped',
    headStyles: { fillColor: [15, 118, 110], textColor: 255, fontSize: 7.5 },
    footStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold', fontSize: 7.5 },
    styles: { fontSize: 7.2, cellPadding: 2 },
    columnStyles: {
      0: { halign: 'center', cellWidth: 7 },
      4: { halign: 'right' },
      5: { halign: 'right' },
      6: { halign: 'right' },
      7: { halign: 'right', fontStyle: 'bold' },
    },
  });

  // Section 4: Payment Method Totals
  y = (doc as any).lastAutoTable.finalY + 8;
  if (y > 240) {
    doc.addPage();
    y = 18;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text('4. Payment Method Totals', 14, y);

  autoTable(doc, {
    startY: y + 3,
    head: [['Payment Method', 'Farm Tours', 'POS Receipts', 'Total Tx', 'Share %', 'Total (KSH)']],
    body:
      report.paymentMethods.length === 0
        ? [['No transactions recorded in this Sun–Sat week.', '0', '0', '0', '0.0%', formatKsh(0)]]
        : report.paymentMethods.map((pm) => [
            pm.paymentMethod,
            String(pm.tourBookingsCount),
            String(pm.posReceiptsCount),
            String(pm.totalTransactions),
            `${pm.sharePct.toFixed(1)}%`,
            formatKsh(pm.totalKsh),
          ]),
    foot:
      report.paymentMethods.length > 0
        ? [
            [
              'TOTAL',
              String(report.kpis.directTourCount),
              String(report.kpis.posReceiptsCount),
              String(report.kpis.directTourCount + report.kpis.posReceiptsCount),
              '100.0%',
              formatKsh(report.kpis.totalRevenueKsh),
            ],
          ]
        : undefined,
    theme: 'grid',
    headStyles: { fillColor: [21, 128, 61], textColor: 255, fontSize: 7.8 },
    footStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold', fontSize: 7.8 },
    styles: { fontSize: 7.5, cellPadding: 2.2 },
    columnStyles: {
      1: { halign: 'right' },
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right', fontStyle: 'bold' },
    },
  });

  // Section 5: Itemized Sales Appendix (Landscape page for legibility)
  doc.addPage('a4', 'landscape');
  if (logoBytes) {
    const landWidth = doc.internal.pageSize.getWidth();
    doc.addImage(logoBytes, 'PNG', landWidth - 14 - 16, 6, 16, 16, 'sg_logo', 'NONE');
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text(
    `5. Itemized Sales Appendix — ${report.weekInfo.label}`,
    14,
    15
  );
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Includes all non-cancelled direct farm tour bookings and POS product sales (${report.itemizedSales.length} record(s)). Cancelled tours excluded: ${report.kpis.cancelledToursCount}.`,
    14,
    20.5
  );

  autoTable(doc, {
    startY: 24,
    head: [
      [
        'Date',
        'Type',
        'Client / Customer',
        'Details (Guests / Items)',
        'Guides',
        'Split',
        'Per-Guide',
        'Payment',
        'Status',
        'Total (KSH)',
      ],
    ],
    body:
      report.itemizedSales.length === 0
        ? [['—', '—', 'No itemized sales recorded in this Sun–Sat week.', '—', '—', '—', '—', '—', '—', formatKsh(0)]]
        : report.itemizedSales.map((it) => [
            it.date,
            it.type,
            it.clientOrCustomer,
            it.details,
            it.guidesAssigned,
            it.splitType,
            formatKsh(it.perGuideShareKsh),
            it.paymentMethod,
            it.status,
            formatKsh(it.totalKsh),
          ]),
    foot:
      report.itemizedSales.length > 0
        ? [
            [
              '',
              'TOTAL',
              `${report.itemizedSales.length} transaction(s)`,
              '',
              '',
              '',
              '',
              '',
              '',
              formatKsh(report.kpis.totalRevenueKsh),
            ],
          ]
        : undefined,
    theme: 'striped',
    headStyles: { fillColor: [30, 41, 59], textColor: 255, fontSize: 7.2 },
    footStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold', fontSize: 7.2 },
    styles: { fontSize: 6.8, cellPadding: 1.8, overflow: 'linebreak' },
    columnStyles: {
      0: { cellWidth: 19 },
      1: { cellWidth: 17 },
      2: { cellWidth: 32 },
      3: { cellWidth: 74 },
      4: { cellWidth: 30 },
      5: { cellWidth: 16 },
      6: { halign: 'right', cellWidth: 22 },
      7: { cellWidth: 20 },
      8: { cellWidth: 16 },
      9: { halign: 'right', fontStyle: 'bold', cellWidth: 23 },
    },
  });

  // Page footer numbering
  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    const pw = doc.internal.pageSize.getWidth();
    const ph = doc.internal.pageSize.getHeight();
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Sensory Garden Kenya · Sun–Sat Guide Sales Report (${report.weekInfo.sundayDate} – ${report.weekInfo.saturdayDate}) · Currency: KSH`,
      14,
      ph - 7
    );
    doc.text(`Page ${i} of ${pageCount}`, pw - 14, ph - 7, { align: 'right' });
  }

  doc.save(
    `SensoryGarden_GuideSales_${report.weekInfo.sundayDate}_to_${report.weekInfo.saturdayDate}.pdf`
  );
}

// --- Limuru E-Bikes Tigoni: Sun–Fri Guide Sales & Ride Report (CSV & PDF) ---

export interface EbikeGuideLeaderboardRow {
  rank: number;
  guideName: string;
  isTigoniSenior: boolean;
  soloSalesKsh: number;
  splitSalesKsh: number;
  assignedRides: number;
  splitCount: number;
  salesSharePct: number;
  totalAttributedKsh: number;
  guidePayKsh: number;
}

export interface EbikePackageBreakdownRow {
  rank: number;
  packageName: string;
  bookingsCount: number;
  ridersCount: number;
  includesSensoryCombo: boolean;
  sharePct: number;
  revenueKsh: number;
}

export interface EbikePaymentMethodRow {
  paymentMethod: string;
  bookingsCount: number;
  sharePct: number;
  totalKsh: number;
}

export interface EbikeItemizedBookingRow {
  date: string;
  referenceId: string;
  clientName: string;
  packageName: string;
  ridersCount: number;
  guidesAssigned: string;
  splitType: string;
  perGuideShareKsh: number;
  guidePayBreakdown: string;
  guidePayTotalKsh: number;
  paymentMethod: string;
  status: string;
  totalKsh: number;
}

export interface LimuruEbikeReportData {
  weekInfo: SunFriWeekInfo;
  strictSunToFriOnly: boolean;
  generatedAtIso: string;
  currency: 'KSH';
  kpis: {
    totalRevenueKsh: number;
    bookingsCount: number;
    totalRiders: number;
    comboRidesCount: number;
    comboCrossLinkKsh: number;
    cancelledCount: number;
    avgBookingKsh: number;
    activeGuidesCount: number;
    totalGuideAssignments: number;
    totalSplitAssignments: number;
    totalGuidePayKsh: number;
  };
  leaderboard: EbikeGuideLeaderboardRow[];
  packages: EbikePackageBreakdownRow[];
  paymentMethods: EbikePaymentMethodRow[];
  itemizedBookings: EbikeItemizedBookingRow[];
}

export function buildLimuruEbikeReport(params: {
  weekInfo: SunFriWeekInfo;
  strictSunToFriOnly: boolean;
  guideNames: string[];
  ebikeBookings: EbikeBooking[];
}): LimuruEbikeReportData {
  const { weekInfo, strictSunToFriOnly, guideNames, ebikeBookings } = params;
  const weekKey = weekInfo.weekKey;

  const inPeriod = (dateStr: string) => {
    if (!dateStr) return false;
    const info = getSundayToFridayWeekInfo(dateStr);
    if (strictSunToFriOnly && info.isSaturday) return false;
    return info.weekKey === weekKey;
  };

  const allInPeriod = ebikeBookings.filter((b) => inPeriod(b.rideDate));
  const cancelledCount = allInPeriod.filter((b) => b.status === 'cancelled').length;
  const activeBookings = allInPeriod.filter((b) => b.status !== 'cancelled');

  const totalRevenueKsh = activeBookings.reduce((acc, b) => acc + b.totalAmountKsh, 0);
  const totalRiders = activeBookings.reduce((acc, b) => acc + (b.participantsCount || 0), 0);
  const comboBookings = activeBookings.filter((b) => b.includesSensoryGardenTour);
  const comboCrossLinkKsh = comboBookings.reduce(
    (acc, b) => acc + (b.sensoryCrossLinkShareKsh || 0),
    0
  );
  const avgBookingKsh =
    activeBookings.length > 0
      ? Math.round((totalRevenueKsh / activeBookings.length) * 100) / 100
      : 0;

  // Guide leaderboard with solo/split attribution + exact per-ride payout rule
  const guideMap = new Map<
    string,
    {
      guideName: string;
      soloSalesKsh: number;
      splitSalesKsh: number;
      assignedRides: number;
      splitCount: number;
      guidePayKsh: number;
    }
  >();

  const ensureGuide = (name: string) => {
    const existing = guideMap.get(name);
    if (existing) return existing;
    const next = {
      guideName: name,
      soloSalesKsh: 0,
      splitSalesKsh: 0,
      assignedRides: 0,
      splitCount: 0,
      guidePayKsh: 0,
    };
    guideMap.set(name, next);
    return next;
  };

  guideNames.forEach((n) => ensureGuide(n));

  activeBookings.forEach((b) => {
    if (!b.assignedGuides.length) return;
    const share = calculatePerGuideShare(b.totalAmountKsh, b.assignedGuides);
    const isSplit = b.assignedGuides.length > 1;
    b.assignedGuides.forEach((g) => {
      const row = ensureGuide(g);
      if (isSplit) {
        row.splitSalesKsh += share;
        row.splitCount += 1;
      } else {
        row.soloSalesKsh += share;
      }
      row.assignedRides += 1;
      row.guidePayKsh += calculateEbikeGuidePayoutKsh(g, b.packageId);
    });
  });

  const rawLeaderboard = Array.from(guideMap.values())
    .map((r) => ({
      ...r,
      totalAttributedKsh: Math.round((r.soloSalesKsh + r.splitSalesKsh) * 100) / 100,
    }))
    .sort((a, b) =>
      b.totalAttributedKsh !== a.totalAttributedKsh
        ? b.totalAttributedKsh - a.totalAttributedKsh
        : b.guidePayKsh - a.guidePayKsh ||
          b.assignedRides - a.assignedRides ||
          a.guideName.localeCompare(b.guideName)
    );

  const totalSalesBasis = rawLeaderboard.reduce((a, r) => a + r.totalAttributedKsh, 0);

  const leaderboard: EbikeGuideLeaderboardRow[] = rawLeaderboard.map((r, idx) => ({
    rank: idx + 1,
    guideName: r.guideName,
    isTigoniSenior: isEbikeTigoniPremiumGuide(r.guideName),
    soloSalesKsh: Math.round(r.soloSalesKsh * 100) / 100,
    splitSalesKsh: Math.round(r.splitSalesKsh * 100) / 100,
    assignedRides: r.assignedRides,
    splitCount: r.splitCount,
    salesSharePct:
      totalSalesBasis > 0
        ? Math.round((r.totalAttributedKsh / totalSalesBasis) * 1000) / 10
        : 0,
    totalAttributedKsh: r.totalAttributedKsh,
    guidePayKsh: Math.round(r.guidePayKsh * 100) / 100,
  }));

  const activeGuidesCount = leaderboard.filter((g) => g.assignedRides > 0).length;
  const totalGuideAssignments = leaderboard.reduce((a, g) => a + g.assignedRides, 0);
  const totalSplitAssignments = leaderboard.reduce((a, g) => a + g.splitCount, 0);
  const totalGuidePayKsh = leaderboard.reduce((a, g) => a + g.guidePayKsh, 0);

  // Trail Package Breakdown
  const pkgMap = new Map<
    string,
    {
      packageName: string;
      bookingsCount: number;
      ridersCount: number;
      includesSensoryCombo: boolean;
      revenueKsh: number;
    }
  >();

  activeBookings.forEach((b) => {
    const cur = pkgMap.get(b.packageId) || {
      packageName: b.packageName,
      bookingsCount: 0,
      ridersCount: 0,
      includesSensoryCombo: b.includesSensoryGardenTour,
      revenueKsh: 0,
    };
    cur.bookingsCount += 1;
    cur.ridersCount += b.participantsCount || 0;
    cur.revenueKsh += b.totalAmountKsh;
    pkgMap.set(b.packageId, cur);
  });

  const packages: EbikePackageBreakdownRow[] = Array.from(pkgMap.values())
    .sort((a, b) => b.revenueKsh - a.revenueKsh || b.ridersCount - a.ridersCount)
    .map((p, idx) => ({
      rank: idx + 1,
      packageName: p.packageName,
      bookingsCount: p.bookingsCount,
      ridersCount: p.ridersCount,
      includesSensoryCombo: p.includesSensoryCombo,
      sharePct:
        totalRevenueKsh > 0
          ? Math.round((p.revenueKsh / totalRevenueKsh) * 1000) / 10
          : 0,
      revenueKsh: Math.round(p.revenueKsh * 100) / 100,
    }));

  // Payment Method Totals
  const pmMap = new Map<string, { paymentMethod: string; bookingsCount: number; totalKsh: number }>();
  activeBookings.forEach((b) => {
    const key = b.paymentMethod || 'Unspecified';
    const cur = pmMap.get(key) || { paymentMethod: key, bookingsCount: 0, totalKsh: 0 };
    cur.bookingsCount += 1;
    cur.totalKsh += b.totalAmountKsh;
    pmMap.set(key, cur);
  });

  const paymentMethods: EbikePaymentMethodRow[] = Array.from(pmMap.values())
    .sort((a, b) => b.totalKsh - a.totalKsh)
    .map((pm) => ({
      paymentMethod: pm.paymentMethod,
      bookingsCount: pm.bookingsCount,
      sharePct:
        totalRevenueKsh > 0
          ? Math.round((pm.totalKsh / totalRevenueKsh) * 1000) / 10
          : 0,
      totalKsh: Math.round(pm.totalKsh * 100) / 100,
    }));

  // Itemized Ride Sales Appendix
  const itemizedBookings: EbikeItemizedBookingRow[] = activeBookings
    .slice()
    .sort((a, b) =>
      a.rideDate !== b.rideDate
        ? a.rideDate.localeCompare(b.rideDate)
        : a.clientName.localeCompare(b.clientName)
    )
    .map((b) => {
      const guideCount = b.assignedGuides.length;
      const payout = calculateEbikeBookingGuidePayouts(b.assignedGuides, b.packageId);
      return {
        date: b.rideDate,
        referenceId: b.id,
        clientName: b.clientName,
        packageName: b.packageName,
        ridersCount: b.participantsCount || 0,
        guidesAssigned: b.assignedGuides.join(' & ') || 'Unassigned',
        splitType: guideCount > 1 ? `Split (${guideCount})` : 'Solo',
        perGuideShareKsh:
          guideCount > 0
            ? calculatePerGuideShare(b.totalAmountKsh, b.assignedGuides)
            : 0,
        guidePayBreakdown: payout.payouts
          .map((p) => `${p.guideName} ${formatKsh(p.amountKsh)}`)
          .join('; '),
        guidePayTotalKsh: payout.totalPayKsh,
        paymentMethod: b.paymentMethod,
        status: b.status.replace('_', ' '),
        totalKsh: b.totalAmountKsh,
      };
    });

  return {
    weekInfo,
    strictSunToFriOnly,
    generatedAtIso: new Date().toISOString(),
    currency: 'KSH',
    kpis: {
      totalRevenueKsh: Math.round(totalRevenueKsh * 100) / 100,
      bookingsCount: activeBookings.length,
      totalRiders,
      comboRidesCount: comboBookings.length,
      comboCrossLinkKsh: Math.round(comboCrossLinkKsh * 100) / 100,
      cancelledCount,
      avgBookingKsh,
      activeGuidesCount,
      totalGuideAssignments,
      totalSplitAssignments,
      totalGuidePayKsh: Math.round(totalGuidePayKsh * 100) / 100,
    },
    leaderboard,
    packages,
    paymentMethods,
    itemizedBookings,
  };
}

export function exportLimuruEbikeReportCsv(report: LimuruEbikeReportData) {
  const esc = (v: string | number) => {
    const s = String(v ?? '');
    return s.includes(',') || s.includes('"') || s.includes('\n')
      ? `"${s.replace(/"/g, '""')}"`
      : s;
  };
  const row = (cells: Array<string | number>) => cells.map(esc).join(',');
  const lines: string[] = [];

  // 1. Period Metadata
  lines.push(row(['LIMURU E-BIKES TIGONI — WEEKLY GUIDE PAY & SALES REPORT']));
  lines.push(row(['Reporting Week', report.weekInfo.label]));
  lines.push(row(['Start Date (Sunday)', report.weekInfo.sundayDate]));
  lines.push(row(['End Date (Friday)', report.weekInfo.fridayDate]));
  lines.push(
    row([
      'Cycle Mode',
      report.strictSunToFriOnly
        ? 'Strict Sunday to Friday'
        : 'Sunday to Friday + Saturday Extension',
    ])
  );
  lines.push(row(['Currency', report.currency]));
  lines.push(row(['Generated At (UTC)', report.generatedAtIso.replace('T', ' ').slice(0, 19)]));
  lines.push(
    row([
      'Guide Payout Rule',
      'KSH 250 per ride for all guides on all rides; Okoth & Monari earn KSH 500 on Tigoni Trail (KSH 250 on In-Farm Trail).',
    ])
  );
  lines.push('');

  // 2. KPI Totals
  lines.push(row(['KPI TOTALS']));
  lines.push(row(['Metric', 'Value', 'Notes']));
  lines.push(row(['Total E-Bike Revenue (KSH)', report.kpis.totalRevenueKsh, `${report.kpis.bookingsCount} active booking(s) / ${report.kpis.totalRiders} rider(s)`]));
  lines.push(row(['Total Guide Ride Payout (KSH)', report.kpis.totalGuidePayKsh, `${report.kpis.activeGuidesCount} active guide(s) / ${report.kpis.totalGuideAssignments} ride assignment(s)`]));
  lines.push(row(['Average Booking Value (KSH)', report.kpis.avgBookingKsh, 'Non-cancelled bookings']));
  lines.push(row(['Split-Ride Assignments', report.kpis.totalSplitAssignments, 'Guide credits from shared rides']));
  lines.push(row(['Sensory Garden Combo Cross-Links', report.kpis.comboRidesCount, `${formatKsh(report.kpis.comboCrossLinkKsh)} cross-link share`]));
  lines.push(row(['Cancelled Bookings Excluded', report.kpis.cancelledCount, 'Excluded from totals & appendix']));
  lines.push('');

  // 3. Top Guides Leaderboard
  lines.push(row(['TOP GUIDES LEADERBOARD (SALES ATTRIBUTION & RIDE PAYOUT)']));
  lines.push(
    row([
      'Rank',
      'Guide Name',
      'Tigoni Senior Rate',
      'Solo Sales (KSH)',
      'Split Share (KSH)',
      'Assigned Rides',
      'Split Count',
      'Share of Sales (%)',
      'Total Sales Attributed (KSH)',
      'Guide Ride Pay (KSH)',
    ])
  );
  report.leaderboard.forEach((g) => {
    lines.push(
      row([
        g.rank,
        g.guideName,
        g.isTigoniSenior ? 'Yes (KSH 500 Tigoni)' : 'Standard (KSH 250)',
        g.soloSalesKsh,
        g.splitSalesKsh,
        g.assignedRides,
        g.splitCount,
        g.salesSharePct,
        g.totalAttributedKsh,
        g.guidePayKsh,
      ])
    );
  });
  lines.push(
    row([
      '',
      'TOTAL',
      '',
      report.leaderboard.reduce((a, g) => a + g.soloSalesKsh, 0),
      report.leaderboard.reduce((a, g) => a + g.splitSalesKsh, 0),
      report.kpis.totalGuideAssignments,
      report.kpis.totalSplitAssignments,
      report.kpis.totalRevenueKsh > 0 ? 100 : 0,
      report.leaderboard.reduce((a, g) => a + g.totalAttributedKsh, 0),
      report.kpis.totalGuidePayKsh,
    ])
  );
  lines.push('');

  // 4. Trail Packages Breakdown
  lines.push(row(['TRAIL PACKAGE BREAKDOWN']));
  lines.push(row(['Rank', 'Package', 'Bookings', 'Riders', 'Sensory Combo', 'Share (%)', 'Revenue (KSH)']));
  if (report.packages.length === 0) {
    lines.push(row(['', 'No rides recorded in this period', 0, 0, 'No', 0, 0]));
  } else {
    report.packages.forEach((p) => {
      lines.push(
        row([
          p.rank,
          p.packageName,
          p.bookingsCount,
          p.ridersCount,
          p.includesSensoryCombo ? 'Yes' : 'No',
          p.sharePct,
          p.revenueKsh,
        ])
      );
    });
    lines.push(row(['', 'TOTAL', report.kpis.bookingsCount, report.kpis.totalRiders, '', 100, report.kpis.totalRevenueKsh]));
  }
  lines.push('');

  // 5. Payment Method Totals
  lines.push(row(['PAYMENT METHOD TOTALS']));
  lines.push(row(['Payment Method', 'Bookings', 'Share (%)', 'Total Amount (KSH)']));
  if (report.paymentMethods.length === 0) {
    lines.push(row(['No bookings recorded', 0, 0, 0]));
  } else {
    report.paymentMethods.forEach((pm) => {
      lines.push(row([pm.paymentMethod, pm.bookingsCount, pm.sharePct, pm.totalKsh]));
    });
    lines.push(row(['TOTAL', report.kpis.bookingsCount, 100, report.kpis.totalRevenueKsh]));
  }
  lines.push('');

  // 6. Itemized Ride Sales Appendix
  lines.push(row(['ITEMIZED RIDE SALES APPENDIX']));
  lines.push(
    row([
      'Date',
      'Reference ID',
      'Client / Group',
      'Package',
      'Riders',
      'Guides Assigned',
      'Split Type',
      'Per-Guide Share (KSH)',
      'Guide Pay Breakdown',
      'Guide Pay Total (KSH)',
      'Payment Method',
      'Status',
      'Total (KSH)',
    ])
  );
  if (report.itemizedBookings.length === 0) {
    lines.push(row(['', '', 'No rides recorded in this period', '', 0, '', '', 0, '', 0, '', '', 0]));
  } else {
    report.itemizedBookings.forEach((it) => {
      lines.push(
        row([
          it.date,
          it.referenceId,
          it.clientName,
          it.packageName,
          it.ridersCount,
          it.guidesAssigned,
          it.splitType,
          it.perGuideShareKsh,
          it.guidePayBreakdown,
          it.guidePayTotalKsh,
          it.paymentMethod,
          it.status,
          it.totalKsh,
        ])
      );
    });
    lines.push(
      row([
        '',
        '',
        `TOTAL (${report.itemizedBookings.length} booking(s))`,
        '',
        report.kpis.totalRiders,
        '',
        '',
        '',
        '',
        report.kpis.totalGuidePayKsh,
        '',
        '',
        report.kpis.totalRevenueKsh,
      ])
    );
  }

  const blob = new Blob([lines.join('\n')], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `LimuruEBikes_GuideSales_${report.weekInfo.sundayDate}_to_${report.weekInfo.fridayDate}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export async function exportLimuruEbikeReportPdf(report: LimuruEbikeReportData) {
  const logoBytes = await loadLimuruEbikeLogoBytes();
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const generatedLabel = report.generatedAtIso.replace('T', ' ').slice(0, 16) + ' UTC';
  const cycleLabel = report.strictSunToFriOnly
    ? 'Strict Sunday – Friday'
    : 'Sunday – Friday + Weekend Extension';

  // Header Banner (white surface keeps the 500x500 RGBA badge crystal clear with zero re-encoding)
  if (logoBytes) {
    doc.setFillColor(255, 255, 255);
    doc.rect(0, 0, pageWidth, 35, 'F');
    doc.addImage(logoBytes, 'PNG', 12, 3, 29, 29, 'ebike_logo', 'NONE');

    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14.5);
    doc.text('Limuru E-Bikes Tigoni — Guide & Ride Report', 45, 13.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(51, 65, 85);
    doc.text(
      `Reporting Period: ${report.weekInfo.label} (${cycleLabel})`,
      45,
      20.5
    );
    doc.setFontSize(8.2);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Dates: ${report.weekInfo.sundayDate} to ${report.weekInfo.fridayDate}  ·  Currency: Kenyan Shillings (KSH)  ·  Generated: ${generatedLabel}`,
      45,
      27
    );
    doc.setFillColor(217, 119, 6);
    doc.rect(0, 35, pageWidth, 1.3, 'F');
  } else {
    doc.setFillColor(15, 23, 42);
    doc.rect(0, 0, pageWidth, 34, 'F');
    doc.setFillColor(217, 119, 6);
    doc.rect(0, 34, pageWidth, 2, 'F');

    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(15);
    doc.text('Limuru E-Bikes Tigoni — Guide & Ride Report', 14, 13.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.text(
      `Reporting Period: ${report.weekInfo.label} (${cycleLabel})`,
      14,
      20.5
    );
    doc.setFontSize(8.2);
    doc.setTextColor(203, 213, 225);
    doc.text(
      `Dates: ${report.weekInfo.sundayDate} to ${report.weekInfo.fridayDate}  ·  Currency: Kenyan Shillings (KSH)  ·  Generated: ${generatedLabel}`,
      14,
      27
    );
  }

  // Section 1: KPI Totals
  let y = 45;
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('1. Period Metadata & KPI Totals (KSH)', 14, y);

  autoTable(doc, {
    startY: y + 3,
    head: [['KPI / Metric', 'Volume / Activity', 'Amount (KSH)']],
    body: [
      [
        'Total E-Bike Revenue',
        `${report.kpis.bookingsCount} booking(s) · ${report.kpis.totalRiders} rider(s)`,
        formatKsh(report.kpis.totalRevenueKsh),
      ],
      [
        'Total Guide Ride Payout',
        `${report.kpis.activeGuidesCount} active guide(s) · ${report.kpis.totalGuideAssignments} ride assignment(s)`,
        formatKsh(report.kpis.totalGuidePayKsh),
      ],
      [
        'Average Booking Value',
        'Non-cancelled rides',
        formatKsh(report.kpis.avgBookingKsh),
      ],
      [
        'Split-Ride Assignments',
        `${report.kpis.totalSplitAssignments} shared guide credit(s)`,
        '—',
      ],
      [
        'Sensory Garden Combo Cross-Links',
        `${report.kpis.comboRidesCount} combo ride(s)`,
        formatKsh(report.kpis.comboCrossLinkKsh),
      ],
    ],
    theme: 'grid',
    headStyles: { fillColor: [30, 41, 59], textColor: 255, fontSize: 8.5 },
    styles: { fontSize: 8, cellPadding: 2.5 },
    columnStyles: { 2: { halign: 'right', fontStyle: 'bold' } },
  });

  // Section 2: Top Guides Leaderboard
  y = (doc as any).lastAutoTable.finalY + 8;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text('2. Guide Sales Leaderboard & Ride Payout (KSH 250 / KSH 500 Tigoni)', 14, y);

  autoTable(doc, {
    startY: y + 3,
    head: [
      [
        '#',
        'Guide Name',
        'Solo Sales',
        'Split Share',
        'Rides',
        'Splits',
        'Share %',
        'Total Sales',
        'Guide Pay',
      ],
    ],
    body: report.leaderboard.map((g) => [
      String(g.rank),
      g.isTigoniSenior ? `${g.guideName} (500 Tigoni)` : g.guideName,
      formatKsh(g.soloSalesKsh),
      formatKsh(g.splitSalesKsh),
      String(g.assignedRides),
      String(g.splitCount),
      `${g.salesSharePct.toFixed(1)}%`,
      formatKsh(g.totalAttributedKsh),
      formatKsh(g.guidePayKsh),
    ]),
    foot: [
      [
        '',
        'TOTAL',
        formatKsh(report.leaderboard.reduce((a, g) => a + g.soloSalesKsh, 0)),
        formatKsh(report.leaderboard.reduce((a, g) => a + g.splitSalesKsh, 0)),
        String(report.kpis.totalGuideAssignments),
        String(report.kpis.totalSplitAssignments),
        report.kpis.totalRevenueKsh > 0 ? '100.0%' : '0.0%',
        formatKsh(report.leaderboard.reduce((a, g) => a + g.totalAttributedKsh, 0)),
        formatKsh(report.kpis.totalGuidePayKsh),
      ],
    ],
    theme: 'striped',
    headStyles: { fillColor: [217, 119, 6], textColor: 255, fontSize: 7.4 },
    footStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold', fontSize: 7.4 },
    styles: { fontSize: 7.1, cellPadding: 2 },
    columnStyles: {
      0: { halign: 'center', cellWidth: 7 },
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right' },
      6: { halign: 'right' },
      7: { halign: 'right', fontStyle: 'bold' },
      8: { halign: 'right', fontStyle: 'bold' },
    },
  });

  // Section 3: Trail Package Breakdown
  y = (doc as any).lastAutoTable.finalY + 8;
  if (y > 235) {
    doc.addPage();
    y = 18;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text('3. Trail Package Breakdown', 14, y);

  autoTable(doc, {
    startY: y + 3,
    head: [['#', 'Trail Package', 'Bookings', 'Riders', 'Combo', 'Share %', 'Revenue (KSH)']],
    body:
      report.packages.length === 0
        ? [['—', 'No rides recorded in this period.', '0', '0', '—', '0.0%', formatKsh(0)]]
        : report.packages.map((p) => [
            String(p.rank),
            p.packageName,
            String(p.bookingsCount),
            String(p.ridersCount),
            p.includesSensoryCombo ? 'Yes' : 'No',
            `${p.sharePct.toFixed(1)}%`,
            formatKsh(p.revenueKsh),
          ]),
    foot:
      report.packages.length > 0
        ? [['', 'TOTAL', String(report.kpis.bookingsCount), String(report.kpis.totalRiders), '', '100.0%', formatKsh(report.kpis.totalRevenueKsh)]]
        : undefined,
    theme: 'striped',
    headStyles: { fillColor: [30, 41, 59], textColor: 255, fontSize: 7.5 },
    footStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold', fontSize: 7.5 },
    styles: { fontSize: 7.2, cellPadding: 2 },
    columnStyles: {
      0: { halign: 'center', cellWidth: 7 },
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'center' },
      5: { halign: 'right' },
      6: { halign: 'right', fontStyle: 'bold' },
    },
  });

  // Section 4: Payment Method Totals
  y = (doc as any).lastAutoTable.finalY + 8;
  if (y > 240) {
    doc.addPage();
    y = 18;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text('4. Payment Method Totals', 14, y);

  autoTable(doc, {
    startY: y + 3,
    head: [['Payment Method', 'Bookings', 'Share %', 'Total (KSH)']],
    body:
      report.paymentMethods.length === 0
        ? [['No bookings recorded in this period.', '0', '0.0%', formatKsh(0)]]
        : report.paymentMethods.map((pm) => [
            pm.paymentMethod,
            String(pm.bookingsCount),
            `${pm.sharePct.toFixed(1)}%`,
            formatKsh(pm.totalKsh),
          ]),
    foot:
      report.paymentMethods.length > 0
        ? [['TOTAL', String(report.kpis.bookingsCount), '100.0%', formatKsh(report.kpis.totalRevenueKsh)]]
        : undefined,
    theme: 'grid',
    headStyles: { fillColor: [21, 128, 61], textColor: 255, fontSize: 7.8 },
    footStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold', fontSize: 7.8 },
    styles: { fontSize: 7.5, cellPadding: 2.2 },
    columnStyles: {
      1: { halign: 'right' },
      2: { halign: 'right' },
      3: { halign: 'right', fontStyle: 'bold' },
    },
  });

  // Section 5: Itemized Ride Sales Appendix (Landscape page for legibility)
  doc.addPage('a4', 'landscape');
  if (logoBytes) {
    const landWidth = doc.internal.pageSize.getWidth();
    doc.addImage(logoBytes, 'PNG', landWidth - 14 - 16, 6, 16, 16, 'ebike_logo', 'NONE');
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text(`5. Itemized Ride Sales Appendix — ${report.weekInfo.label}`, 14, 15);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Includes all non-cancelled ride bookings (${report.itemizedBookings.length} record(s)). Cancelled rides excluded: ${report.kpis.cancelledCount}.`,
    14,
    20.5
  );

  autoTable(doc, {
    startY: 24,
    head: [
      [
        'Date',
        'Client / Group',
        'Package',
        'Riders',
        'Guides',
        'Split',
        'Guide Pay Breakdown',
        'Pay Total',
        'Payment',
        'Status',
        'Total (KSH)',
      ],
    ],
    body:
      report.itemizedBookings.length === 0
        ? [['—', 'No rides recorded in this period.', '—', '0', '—', '—', '—', formatKsh(0), '—', '—', formatKsh(0)]]
        : report.itemizedBookings.map((it) => [
            it.date,
            it.clientName,
            it.packageName,
            String(it.ridersCount),
            it.guidesAssigned,
            it.splitType,
            it.guidePayBreakdown || '—',
            formatKsh(it.guidePayTotalKsh),
            it.paymentMethod,
            it.status,
            formatKsh(it.totalKsh),
          ]),
    foot:
      report.itemizedBookings.length > 0
        ? [
            [
              '',
              `TOTAL (${report.itemizedBookings.length})`,
              '',
              String(report.kpis.totalRiders),
              '',
              '',
              '',
              formatKsh(report.kpis.totalGuidePayKsh),
              '',
              '',
              formatKsh(report.kpis.totalRevenueKsh),
            ],
          ]
        : undefined,
    theme: 'striped',
    headStyles: { fillColor: [30, 41, 59], textColor: 255, fontSize: 7 },
    footStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold', fontSize: 7 },
    styles: { fontSize: 6.7, cellPadding: 1.8, overflow: 'linebreak' },
    columnStyles: {
      0: { cellWidth: 19 },
      1: { cellWidth: 30 },
      2: { cellWidth: 38 },
      3: { halign: 'right', cellWidth: 12 },
      4: { cellWidth: 28 },
      5: { cellWidth: 15 },
      6: { cellWidth: 44 },
      7: { halign: 'right', cellWidth: 21 },
      8: { cellWidth: 20 },
      9: { cellWidth: 17 },
      10: { halign: 'right', fontStyle: 'bold', cellWidth: 24 },
    },
  });

  // Page footer numbering
  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    const pw = doc.internal.pageSize.getWidth();
    const ph = doc.internal.pageSize.getHeight();
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Limuru E-Bikes Tigoni · Sun–Fri Guide & Ride Report (${report.weekInfo.sundayDate} – ${report.weekInfo.fridayDate}) · Currency: KSH`,
      14,
      ph - 7
    );
    doc.text(`Page ${i} of ${pageCount}`, pw - 14, ph - 7, { align: 'right' });
  }

  doc.save(
    `LimuruEBikes_GuideSales_${report.weekInfo.sundayDate}_to_${report.weekInfo.fridayDate}.pdf`
  );
}
