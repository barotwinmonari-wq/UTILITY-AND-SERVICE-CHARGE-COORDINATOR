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

export function exportWeeklyReportPdf(params: {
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
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 32, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text(
    isSunSat
      ? 'Sensory Garden Kenya'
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

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('1. Weekly Financial Summary (KSH)', 14, 42);

  autoTable(doc, {
    startY: 45,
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
      : `SensoryGarden_LimuruEBikes_Report_${params.weekInfo.weekKey}.pdf`
  );
}
