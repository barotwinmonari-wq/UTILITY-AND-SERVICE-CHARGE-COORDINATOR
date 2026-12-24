import React, { useEffect, useMemo, useRef, useState } from 'react';
import sensoryHeroImg from '../assets/images/sensory_garden_kenya_1797597940780.jpg';
import {
  AppUser,
  BookingResidencyType,
  BookingStatus,
  EbikeBooking,
  ExperiencePaymentMethod,
  GoogleCalendarEvent,
  GuideProfile,
  SensoryGardenBooking,
  SensoryPosSale,
  SensoryProduct,
} from '../types';
import { SENSORY_GARDEN_RATES } from '../data/experiencesCatalog';
import {
  buildSensoryGuideSalesReport,
  calculatePerGuideShare,
  calculateSensoryGroupFee,
  computeGuidePerformance,
  exportSensoryGuideSalesCsv,
  exportSensoryGuideSalesPdf,
  formatKsh,
  formatSensoryResidencySummary,
  getAvailableSunSatWeeks,
  getSundayToSaturdayWeekInfo,
} from '../utils/experiencesLogic';
import { createGoogleCalendarEvent } from '../utils/googleCalendarSync';
import { CalendarMappingSettings } from '../utils/experiencesStorage';
import { SensorySubTab } from './Navbar';
import { GuideSelector } from './GuideSelector';
import { SensoryPosInventory } from './SensoryPosInventory';
import { SensoryGardenAnalytics } from './SensoryGardenAnalytics';
import { GoogleCalendarPanel } from './GoogleCalendarPanel';
import {
  BookingsCalendarPicker,
  formatDisplayDate,
} from './BookingsCalendarPicker';
import {
  CheckCircle2,
  Calendar,
  Search,
  Trash2,
  UserCheck,
  Sprout,
  Download,
  FileText,
  FileSpreadsheet,
  ChevronDown,
} from 'lucide-react';

interface SensoryGardenDashboardProps {
  activeSubTab: SensorySubTab;
  onSubTabChange: (tab: SensorySubTab) => void;
  bookings: SensoryGardenBooking[];
  ebikeBookings: EbikeBooking[];
  products: SensoryProduct[];
  posSales: SensoryPosSale[];
  guides: GuideProfile[];
  currentUser: AppUser | null;
  accessToken: string | null;
  onGoogleSignIn: () => void;
  onDirectGisSignIn: () => void;
  isSigningIn?: boolean;
  authError?: string | null;
  calendarMapping: CalendarMappingSettings;
  onSaveCalendarMapping: (cfg: CalendarMappingSettings) => void;
  onSaveBooking: (booking: SensoryGardenBooking) => Promise<void>;
  onDeleteBooking: (id: string) => Promise<void>;
  onCompletePosSale: (
    sale: SensoryPosSale,
    updatedProducts: SensoryProduct[]
  ) => Promise<void>;
  onUpdateProduct: (product: SensoryProduct) => Promise<void>;
  onDeleteProduct: (product: SensoryProduct) => Promise<void>;
  onAddGuide: (name: string) => Promise<void>;
  onNotify: (msg: string) => void;
  openRegisterSignal?: number;
}

export const SensoryGardenDashboard: React.FC<SensoryGardenDashboardProps> = ({
  activeSubTab,
  onSubTabChange,
  bookings,
  ebikeBookings,
  products,
  posSales,
  guides,
  currentUser,
  accessToken,
  onGoogleSignIn,
  onDirectGisSignIn,
  isSigningIn,
  authError,
  calendarMapping,
  onSaveCalendarMapping,
  onSaveBooking,
  onDeleteBooking,
  onCompletePosSale,
  onUpdateProduct,
  onDeleteProduct,
  onAddGuide,
  onNotify,
}) => {
  // Registration form state
  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const [visitDate, setVisitDate] = useState(() =>
    new Date().toISOString().split('T')[0]
  );
  const [startTime, setStartTime] = useState('10:00');
  const [endTime, setEndTime] = useState('12:00');
  const [residencyMode, setResidencyMode] =
    useState<BookingResidencyType>('resident');
  const [residentAdults, setResidentAdults] = useState<number>(2);
  const [residentTeens, setResidentTeens] = useState<number>(0);
  const [residentChildren, setResidentChildren] = useState<number>(0);
  const [nonResidentAdults, setNonResidentAdults] = useState<number>(0);
  const [nonResidentTeens, setNonResidentTeens] = useState<number>(0);
  const [nonResidentChildren, setNonResidentChildren] = useState<number>(0);
  const [assignedGuides, setAssignedGuides] = useState<string[]>(['Mirundia']);
  const [status, setStatus] = useState<BookingStatus>('checked_in');
  const [paymentMethod, setPaymentMethod] =
    useState<ExperiencePaymentMethod>('M-Pesa');
  const [notes, setNotes] = useState('');
  const [syncToCalendar, setSyncToCalendar] = useState<boolean>(true);
  const [importedCalendarEventId, setImportedCalendarEventId] = useState<
    string | undefined
  >(undefined);
  const [isSaving, setIsSaving] = useState(false);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [selectedBookingDate, setSelectedBookingDate] = useState<string | null>(null);
  const [showBookingCalendar, setShowBookingCalendar] = useState<boolean>(true);
  const [calendarView, setCalendarView] = useState<{ year: number; month: number }>(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });

  // Weekly guide cycle filter (Sunday to Saturday)
  const availableWeeks = useMemo(
    () => getAvailableSunSatWeeks(bookings, posSales, []),
    [bookings, posSales]
  );
  const [selectedWeekKey, setSelectedWeekKey] = useState<string>(
    () => getSundayToSaturdayWeekInfo(new Date().toISOString().split('T')[0]).weekKey
  );
  const [isReportMenuOpen, setIsReportMenuOpen] = useState(false);
  const reportMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isReportMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        reportMenuRef.current &&
        !reportMenuRef.current.contains(e.target as Node)
      ) {
        setIsReportMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsReportMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [isReportMenuOpen]);

  const feeCalculation = useMemo(
    () =>
      calculateSensoryGroupFee({
        mode: residencyMode,
        residentAdults,
        residentTeens,
        residentChildren,
        nonResidentAdults,
        nonResidentTeens,
        nonResidentChildren,
      }),
    [
      residencyMode,
      residentAdults,
      residentTeens,
      residentChildren,
      nonResidentAdults,
      nonResidentTeens,
      nonResidentChildren,
    ]
  );

  const liveResidencySummary = useMemo(
    () =>
      formatSensoryResidencySummary({
        residencyStatus: feeCalculation.effectiveResidencyStatus,
        adultsCount: feeCalculation.totalAdults,
        teensCount: feeCalculation.totalTeens,
        childrenCount: feeCalculation.totalChildren,
        residentAdultsCount: feeCalculation.res.adults,
        residentTeensCount: feeCalculation.res.teens,
        residentChildrenCount: feeCalculation.res.children,
        nonResidentAdultsCount: feeCalculation.nonRes.adults,
        nonResidentTeensCount: feeCalculation.nonRes.teens,
        nonResidentChildrenCount: feeCalculation.nonRes.children,
      }),
    [feeCalculation]
  );

  const sensoryGuides = useMemo(
    () =>
      guides.filter(
        (g) => g.isActive && g.divisions.includes('sensory_garden')
      ),
    [guides]
  );

  const guidePerformanceRows = useMemo(
    () =>
      computeGuidePerformance(
        sensoryGuides.map((g) => g.name),
        bookings,
        posSales,
        [],
        { weekKey: selectedWeekKey, strictSunToFriOnly: false }
      ),
    [sensoryGuides, bookings, posSales, selectedWeekKey]
  );

  const selectedWeekInfo = useMemo(
    () =>
      availableWeeks.find((w) => w.weekKey === selectedWeekKey) ||
      getSundayToSaturdayWeekInfo(selectedWeekKey),
    [availableWeeks, selectedWeekKey]
  );

  const weeklyGuideReport = useMemo(
    () =>
      buildSensoryGuideSalesReport({
        weekInfo: selectedWeekInfo,
        guideNames: sensoryGuides.map((g) => g.name),
        sgBookings: bookings,
        posSales,
        products,
      }),
    [selectedWeekInfo, sensoryGuides, bookings, posSales, products]
  );

  const handleDownloadGuideReportPdf = async () => {
    setIsReportMenuOpen(false);
    await exportSensoryGuideSalesPdf(weeklyGuideReport);
    onNotify(
      `Downloaded PDF Guide Sales Report (${selectedWeekInfo.label}).`
    );
  };

  const handleDownloadGuideReportCsv = () => {
    exportSensoryGuideSalesCsv(weeklyGuideReport);
    setIsReportMenuOpen(false);
    onNotify(
      `Downloaded CSV Guide Sales Report (${selectedWeekInfo.label}).`
    );
  };

  const summaryMetrics = useMemo(() => {
    const activeTours = bookings.filter((b) => b.status !== 'cancelled');
    const directRevenue = activeTours
      .filter((b) => b.source !== 'ebike_combo')
      .reduce((acc, b) => acc + b.totalAmountKsh, 0);
    const posRevenue = posSales.reduce((acc, s) => acc + s.totalAmountKsh, 0);
    const guestsTotal = activeTours.reduce((acc, b) => acc + b.totalGuests, 0);
    const checkedInCount = activeTours.filter(
      (b) => b.status === 'checked_in' || b.status === 'completed'
    ).length;
    const comboGuests = activeTours
      .filter((b) => b.source === 'ebike_combo')
      .reduce((acc, b) => acc + b.totalGuests, 0);
    return {
      directRevenue,
      posRevenue,
      totalDirectAndPos: directRevenue + posRevenue,
      guestsTotal,
      checkedInCount,
      comboGuests,
    };
  }, [bookings, posSales]);

  const bookingStatsByDate = useMemo(() => {
    const map: Record<string, { count: number; guests: number }> = {};
    bookings.forEach((b) => {
      if (b.status === 'cancelled' || !b.visitDate) return;
      const prev = map[b.visitDate] || { count: 0, guests: 0 };
      map[b.visitDate] = {
        count: prev.count + 1,
        guests: prev.guests + (b.totalGuests || 0),
      };
    });
    return map;
  }, [bookings]);

  const filteredBookings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return bookings.filter((b) => {
      if (selectedBookingDate && b.visitDate !== selectedBookingDate) return false;
      if (statusFilter !== 'all' && b.status !== statusFilter) return false;
      if (!q) return true;
      return (
        b.clientName.toLowerCase().includes(q) ||
        b.assignedGuides.join(' ').toLowerCase().includes(q) ||
        (b.clientPhone || '').toLowerCase().includes(q)
      );
    });
  }, [bookings, searchQuery, statusFilter, selectedBookingDate]);

  const selectedDaySummary = useMemo(() => {
    if (!selectedBookingDate) return null;
    const activeForDay = bookings.filter(
      (b) => b.visitDate === selectedBookingDate && b.status !== 'cancelled'
    );
    const totalGuests = activeForDay.reduce((acc, b) => acc + (b.totalGuests || 0), 0);
    const totalRevenueKsh = activeForDay.reduce(
      (acc, b) => acc + (b.totalAmountKsh || 0),
      0
    );
    return {
      count: activeForDay.length,
      totalGuests,
      totalRevenueKsh,
    };
  }, [bookings, selectedBookingDate]);

  const handleSubmitRegistration = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientName.trim()) {
      onNotify('Enter the client or group name.');
      return;
    }
    if (feeCalculation.totalGuests <= 0) {
      onNotify('Include at least 1 Adult, Teen, or Child guest.');
      return;
    }
    if (assignedGuides.length === 0) {
      onNotify('Assign at least one tour guide.');
      return;
    }

    setIsSaving(true);
    try {
      const bookingId = `sg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      let gcalEventId = importedCalendarEventId;
      let gcalId = importedCalendarEventId
        ? calendarMapping.sensoryCalendarId || 'primary'
        : undefined;

      if (syncToCalendar && accessToken && !gcalEventId) {
        try {
          const targetCal = calendarMapping.sensoryCalendarId || 'primary';
          const created = await createGoogleCalendarEvent(accessToken, targetCal, {
            summary: `[Sensory Garden] ${clientName.trim()} (${feeCalculation.totalGuests} guests)`,
            location: 'Sensory Garden Kenya, Gathoni Park Farm, Limuru',
            dateStr: visitDate,
            startTime,
            endTime,
            attendeeEmail: clientEmail.trim() || undefined,
            description: `Residency: ${liveResidencySummary.label}\nGuests: ${liveResidencySummary.detail}\nTotal: ${formatKsh(feeCalculation.totalAmountKsh)}\nGuides: ${assignedGuides.join(', ')}\n${notes.trim()}`,
          });
          gcalEventId = created.id;
          gcalId = targetCal;
        } catch (calErr: any) {
          onNotify(
            `Saved registration locally, but Google Calendar sync skipped: ${calErr?.message || 'error'}`
          );
        }
      }

      const newBooking: SensoryGardenBooking = {
        id: bookingId,
        clientName: clientName.trim(),
        clientPhone: clientPhone.trim() || undefined,
        clientEmail: clientEmail.trim() || undefined,
        visitDate,
        startTime,
        endTime,
        residencyStatus: feeCalculation.effectiveResidencyStatus,
        adultsCount: feeCalculation.totalAdults,
        teensCount: feeCalculation.totalTeens,
        childrenCount: feeCalculation.totalChildren,
        residentAdultsCount: feeCalculation.res.adults,
        residentTeensCount: feeCalculation.res.teens,
        residentChildrenCount: feeCalculation.res.children,
        nonResidentAdultsCount: feeCalculation.nonRes.adults,
        nonResidentTeensCount: feeCalculation.nonRes.teens,
        nonResidentChildrenCount: feeCalculation.nonRes.children,
        totalGuests: feeCalculation.totalGuests,
        totalAmountKsh: feeCalculation.totalAmountKsh,
        assignedGuides,
        perGuideShareKsh: calculatePerGuideShare(
          feeCalculation.totalAmountKsh,
          assignedGuides
        ),
        status,
        paymentMethod,
        source: importedCalendarEventId ? 'google_calendar' : 'direct',
        googleCalendarEventId: gcalEventId,
        googleCalendarId: gcalId,
        notes: notes.trim() || undefined,
        createdAtMs: Date.now(),
      };

      await onSaveBooking(newBooking);
      setClientName('');
      setClientPhone('');
      setClientEmail('');
      setNotes('');
      setImportedCalendarEventId(undefined);
    } finally {
      setIsSaving(false);
    }
  };

  const handleQuickStatusUpdate = async (
    booking: SensoryGardenBooking,
    nextStatus: BookingStatus
  ) => {
    await onSaveBooking({ ...booking, status: nextStatus });
  };

  const handleImportFromCalendar = (ev: GoogleCalendarEvent) => {
    setClientName(ev.summary.replace(/^\[Sensory Garden\]\s*/i, ''));
    setVisitDate(ev.dateStr);
    setStartTime(ev.startTime);
    setEndTime(ev.endTime);
    setNotes(ev.description || '');
    setImportedCalendarEventId(ev.id);
    setStatus('booked');
    onSubTabChange('bookings');
    onNotify(`Loaded "${ev.summary}" into Sensory Garden registration form.`);
  };

  return (
    <div className="space-y-6">
      {/* Editorial Hero Banner */}
      <div className="relative rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-900 min-h-[156px]">
        <img
          src={sensoryHeroImg}
          alt="Sensory Garden Kenya herb and botanical pathway in Limuru"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-55"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-slate-950/90 via-slate-950/70 to-slate-950/35" />
        <div className="relative p-6 sm:p-8 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="space-y-1.5 max-w-2xl">
            <div className="flex items-center gap-2 text-xs text-emerald-300 font-medium">
              <Sprout className="w-3.5 h-3.5" />
              <span>Sensory Garden Kenya · Limuru Highlands</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
              Sensory Garden Tours, POS & Inventory
            </h1>
            <p className="text-xs sm:text-sm text-slate-300">
              Client check-in with automatic Resident & Non-Resident KSH pricing, Sunday–Saturday guide attribution splits, and botanical POS stock management.
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 lg:gap-6 shrink-0 text-white border-t lg:border-t-0 lg:border-l border-white/15 pt-4 lg:pt-0 lg:pl-6">
            <div>
              <p className="text-[11px] text-slate-300">Tour & POS Revenue</p>
              <p className="text-base sm:text-lg font-bold font-mono tabular-nums">
                {formatKsh(summaryMetrics.totalDirectAndPos)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-300">POS Product Sales</p>
              <p className="text-base sm:text-lg font-bold font-mono tabular-nums">
                {formatKsh(summaryMetrics.posRevenue)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-300">Total Guests</p>
              <p className="text-base sm:text-lg font-bold font-mono tabular-nums">
                {summaryMetrics.guestsTotal}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-300">Checked-In Tours</p>
              <p className="text-base sm:text-lg font-bold font-mono tabular-nums">
                {summaryMetrics.checkedInCount}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Sub-Tab Views */}
      {activeSubTab === 'bookings' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Registration & Check-In Form (5 cols) */}
          <form
            onSubmit={handleSubmitRegistration}
            className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
          >
            <div className="border-b border-slate-100 dark:border-slate-800 pb-3">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Client Registration & Check-In
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {importedCalendarEventId
                  ? 'Completing booking imported from Google Calendar'
                  : 'Calculates KSH fees by residency & age group automatically'}
              </p>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Client / Group Name
                </label>
                <input
                  type="text"
                  required
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  placeholder="e.g. Wanjiku Kamau / Tigoni School Group"
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-emerald-600/30"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Phone Number
                  </label>
                  <input
                    type="tel"
                    value={clientPhone}
                    onChange={(e) => setClientPhone(e.target.value)}
                    placeholder="+254 7..."
                    className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Email (Optional)
                  </label>
                  <input
                    type="email"
                    value={clientEmail}
                    onChange={(e) => setClientEmail(e.target.value)}
                    placeholder="client@example.com"
                    className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Visit Date
                  </label>
                  <input
                    type="date"
                    required
                    value={visitDate}
                    onChange={(e) => setVisitDate(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs font-mono bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Start
                  </label>
                  <input
                    type="time"
                    required
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs font-mono bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    End
                  </label>
                  <input
                    type="time"
                    required
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs font-mono bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>

              {/* Residency Selector */}
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Booking Type / Residency Tier
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      {
                        key: 'resident',
                        title: 'Resident',
                        subtitle: `${SENSORY_GARDEN_RATES.resident.adult.toLocaleString()} / ${SENSORY_GARDEN_RATES.resident.teen.toLocaleString()} / ${SENSORY_GARDEN_RATES.resident.child.toLocaleString()}`,
                      },
                      {
                        key: 'non_resident',
                        title: 'Non-Resident',
                        subtitle: `${SENSORY_GARDEN_RATES.non_resident.adult.toLocaleString()} / ${SENSORY_GARDEN_RATES.non_resident.teen.toLocaleString()} / ${SENSORY_GARDEN_RATES.non_resident.child.toLocaleString()}`,
                      },
                      {
                        key: 'mixed',
                        title: 'Mixed Group',
                        subtitle: 'Res + Non-Res',
                      },
                    ] as Array<{
                      key: BookingResidencyType;
                      title: string;
                      subtitle: string;
                    }>
                  ).map((opt) => {
                    const active = residencyMode === opt.key;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => setResidencyMode(opt.key)}
                        className={`p-2 rounded-lg border text-left transition-colors cursor-pointer ${
                          active
                            ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-600 text-emerald-900 dark:text-emerald-200'
                            : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        <p className="text-xs font-semibold leading-tight">
                          {opt.title}
                        </p>
                        <p className="text-[10px] opacity-80 font-mono tabular-nums mt-0.5 leading-tight">
                          {opt.subtitle}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Age Group Counts */}
              {residencyMode === 'mixed' ? (
                <div className="space-y-2.5">
                  <div className="p-3 rounded-lg border border-emerald-200/80 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/20 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-emerald-900 dark:text-emerald-200">
                        Residents ({feeCalculation.res.totalGuests} guest
                        {feeCalculation.res.totalGuests === 1 ? '' : 's'})
                      </span>
                      <span className="text-[11px] font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                        {formatKsh(feeCalculation.res.totalAmountKsh)}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                          Adults ({SENSORY_GARDEN_RATES.resident.adult.toLocaleString()})
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={500}
                          value={residentAdults}
                          onChange={(e) =>
                            setResidentAdults(Math.max(0, Number(e.target.value) || 0))
                          }
                          className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                          Teens ({SENSORY_GARDEN_RATES.resident.teen.toLocaleString()})
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={500}
                          value={residentTeens}
                          onChange={(e) =>
                            setResidentTeens(Math.max(0, Number(e.target.value) || 0))
                          }
                          className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                          Children ({SENSORY_GARDEN_RATES.resident.child.toLocaleString()})
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={500}
                          value={residentChildren}
                          onChange={(e) =>
                            setResidentChildren(Math.max(0, Number(e.target.value) || 0))
                          }
                          className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="p-3 rounded-lg border border-sky-200/80 dark:border-sky-900/60 bg-sky-50/40 dark:bg-sky-950/20 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-sky-900 dark:text-sky-200">
                        Non-Residents ({feeCalculation.nonRes.totalGuests} guest
                        {feeCalculation.nonRes.totalGuests === 1 ? '' : 's'})
                      </span>
                      <span className="text-[11px] font-mono tabular-nums font-semibold text-sky-700 dark:text-sky-400">
                        {formatKsh(feeCalculation.nonRes.totalAmountKsh)}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                          Adults ({SENSORY_GARDEN_RATES.non_resident.adult.toLocaleString()})
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={500}
                          value={nonResidentAdults}
                          onChange={(e) =>
                            setNonResidentAdults(Math.max(0, Number(e.target.value) || 0))
                          }
                          className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                          Teens ({SENSORY_GARDEN_RATES.non_resident.teen.toLocaleString()})
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={500}
                          value={nonResidentTeens}
                          onChange={(e) =>
                            setNonResidentTeens(Math.max(0, Number(e.target.value) || 0))
                          }
                          className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                          Children ({SENSORY_GARDEN_RATES.non_resident.child.toLocaleString()})
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={500}
                          value={nonResidentChildren}
                          onChange={(e) =>
                            setNonResidentChildren(Math.max(0, Number(e.target.value) || 0))
                          }
                          className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Adults ({formatKsh(SENSORY_GARDEN_RATES[residencyMode].adult)})
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={500}
                      value={
                        residencyMode === 'resident'
                          ? residentAdults
                          : nonResidentAdults
                      }
                      onChange={(e) => {
                        const val = Math.max(0, Number(e.target.value) || 0);
                        if (residencyMode === 'resident') {
                          setResidentAdults(val);
                        } else {
                          setNonResidentAdults(val);
                        }
                      }}
                      className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Teens ({formatKsh(SENSORY_GARDEN_RATES[residencyMode].teen)})
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={500}
                      value={
                        residencyMode === 'resident'
                          ? residentTeens
                          : nonResidentTeens
                      }
                      onChange={(e) => {
                        const val = Math.max(0, Number(e.target.value) || 0);
                        if (residencyMode === 'resident') {
                          setResidentTeens(val);
                        } else {
                          setNonResidentTeens(val);
                        }
                      }}
                      className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Children ({formatKsh(SENSORY_GARDEN_RATES[residencyMode].child)})
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={500}
                      value={
                        residencyMode === 'resident'
                          ? residentChildren
                          : nonResidentChildren
                      }
                      onChange={(e) => {
                        const val = Math.max(0, Number(e.target.value) || 0);
                        if (residencyMode === 'resident') {
                          setResidentChildren(val);
                        } else {
                          setNonResidentChildren(val);
                        }
                      }}
                      className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                    />
                  </div>
                </div>
              )}

              <GuideSelector
                guides={sensoryGuides}
                selectedGuides={assignedGuides}
                onChangeSelected={setAssignedGuides}
                totalAmountKsh={feeCalculation.totalAmountKsh}
                onAddGuide={onAddGuide}
                label="Assign Sensory Garden Guide(s)"
              />

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Check-In Status
                  </label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as BookingStatus)}
                    className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                  >
                    <option value="checked_in">Checked In (Walk-in)</option>
                    <option value="booked">Booked (Upcoming)</option>
                    <option value="completed">Completed</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Payment Method
                  </label>
                  <select
                    value={paymentMethod}
                    onChange={(e) =>
                      setPaymentMethod(e.target.value as ExperiencePaymentMethod)
                    }
                    className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                  >
                    <option value="M-Pesa">M-Pesa</option>
                    <option value="Cash">Cash</option>
                    <option value="Card">Card</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="Pending">Pending</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Notes (Optional)
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Dietary notes, tea tasting request, wheelchair access..."
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
                <input
                  type="checkbox"
                  checked={syncToCalendar}
                  onChange={(e) => setSyncToCalendar(e.target.checked)}
                  className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                />
                <span>
                  Sync to Google Calendar{' '}
                  {accessToken ? '(Ready)' : '(Connect Google in Calendar tab)'}
                </span>
              </label>

              {/* Calculated Total Banner */}
              <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-3">
                <div className="text-xs text-slate-600 dark:text-slate-300 min-w-0">
                  <p className="font-medium">
                    {feeCalculation.totalGuests} Guest(s) ·{' '}
                    {liveResidencySummary.label}
                  </p>
                  <p className="text-[11px] text-slate-500 font-mono tabular-nums truncate">
                    {liveResidencySummary.detail}
                  </p>
                  {feeCalculation.effectiveResidencyStatus === 'mixed' && (
                    <p className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                      {formatKsh(feeCalculation.res.totalAmountKsh)} +{' '}
                      {formatKsh(feeCalculation.nonRes.totalAmountKsh)}
                    </p>
                  )}
                </div>
                <div className="text-right shrink-0">
                  <p className="text-[11px] text-slate-500">Total Fee</p>
                  <p className="text-lg font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                    {formatKsh(feeCalculation.totalAmountKsh)}
                  </p>
                </div>
              </div>

              <button
                type="submit"
                disabled={isSaving}
                className="w-full py-2.5 px-4 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
              >
                <UserCheck className="w-4 h-4" />
                <span>
                  {isSaving ? 'Saving Booking...' : 'Save Client Registration'}
                </span>
              </button>
            </div>
          </form>

          {/* Bookings & Check-In Ledger (7 cols) */}
          <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Farm Tour Bookings & Check-Ins
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Includes cross-linked guests from Limuru E-Bikes combo packages
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowBookingCalendar((prev) => !prev)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                    showBookingCalendar
                      ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                      : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700'
                  }`}
                >
                  <Calendar className="w-3.5 h-3.5" />
                  <span>{showBookingCalendar ? 'Hide Calendar' : 'Calendar'}</span>
                </button>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search client or guide..."
                    className="pl-8 pr-3 py-1.5 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg w-40 sm:w-44"
                  />
                </div>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="px-2.5 py-1.5 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                >
                  <option value="all">All Status</option>
                  <option value="booked">Booked</option>
                  <option value="checked_in">Checked In</option>
                  <option value="completed">Completed</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </div>
            </div>

            {showBookingCalendar && (
              <BookingsCalendarPicker
                selectedDate={selectedBookingDate}
                onSelectDate={(dateStr) => setSelectedBookingDate(dateStr)}
                viewYear={calendarView.year}
                viewMonth={calendarView.month}
                onChangeMonth={(year, month) => setCalendarView({ year, month })}
                statsByDate={bookingStatsByDate}
              />
            )}

            {selectedBookingDate && selectedDaySummary && (
              <div className="px-5 py-2.5 bg-emerald-50/60 dark:bg-emerald-950/30 border-b border-emerald-100 dark:border-emerald-900/50 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2 text-emerald-950 dark:text-emerald-200">
                  <span className="font-semibold">
                    {formatDisplayDate(selectedBookingDate)}
                  </span>
                  <span aria-hidden="true" className="text-emerald-600/60">·</span>
                  <span className="font-mono tabular-nums">
                    {selectedDaySummary.count} booking{selectedDaySummary.count === 1 ? '' : 's'}
                  </span>
                  <span aria-hidden="true" className="text-emerald-600/60">·</span>
                  <span className="font-mono tabular-nums">
                    {selectedDaySummary.totalGuests} guest{selectedDaySummary.totalGuests === 1 ? '' : 's'}
                  </span>
                  <span aria-hidden="true" className="text-emerald-600/60">·</span>
                  <span className="font-mono tabular-nums font-semibold">
                    {formatKsh(selectedDaySummary.totalRevenueKsh)}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setVisitDate(selectedBookingDate);
                      onNotify(`Registration form date set to ${formatDisplayDate(selectedBookingDate)}.`);
                    }}
                    className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300 hover:underline cursor-pointer"
                  >
                    Use date in form
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedBookingDate(null)}
                    className="text-[11px] font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer"
                  >
                    Show all
                  </button>
                </div>
              </div>
            )}

            {filteredBookings.length === 0 ? (
              <div className="p-10 text-center space-y-2.5">
                <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                  {selectedBookingDate
                    ? `No clients registered for ${formatDisplayDate(selectedBookingDate)}`
                    : 'No Sensory Garden bookings recorded yet'}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {selectedBookingDate
                    ? 'Select another highlighted day on the calendar or view all registered dates.'
                    : 'Register a client on the left or import an event from Google Calendar.'}
                </p>
                {selectedBookingDate && (
                  <div className="flex items-center justify-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setVisitDate(selectedBookingDate)}
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer"
                    >
                      Register for This Day
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedBookingDate(null)}
                      className="px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      Show All Dates
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredBookings.map((b) => (
                  <div
                    key={b.id}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {b.clientName}
                        </span>
                        <span className="text-xs text-slate-500 font-mono tabular-nums">
                          · {b.visitDate} ({b.startTime}–{b.endTime})
                        </span>
                        {b.googleCalendarEventId && (
                          <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 dark:text-emerald-400">
                            · <Calendar className="w-3 h-3" /> Synced
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                        {(() => {
                          const resInfo = formatSensoryResidencySummary(b);
                          return (
                            <>
                              <span
                                className={
                                  b.residencyStatus === 'mixed'
                                    ? 'font-medium text-emerald-700 dark:text-emerald-400'
                                    : undefined
                                }
                              >
                                {resInfo.label}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono tabular-nums">
                                {resInfo.detail}
                              </span>
                            </>
                          );
                        })()}
                        <span aria-hidden="true">·</span>
                        <span>
                          Guides: {b.assignedGuides.join(' & ')}
                          {b.assignedGuides.length > 1 &&
                            ` (${formatKsh(b.perGuideShareKsh)} ea)`}
                        </span>
                        {b.source === 'ebike_combo' && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-medium text-sky-700 dark:text-sky-400">
                              Cross-linked from E-Bikes Combo
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                      <div className="text-right">
                        <p className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                          {b.source === 'ebike_combo'
                            ? `${formatKsh(b.totalAmountKsh)} share`
                            : formatKsh(b.totalAmountKsh)}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {b.paymentMethod} ·{' '}
                          <span
                            className={
                              b.status === 'checked_in' ||
                              b.status === 'completed'
                                ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                                : b.status === 'cancelled'
                                  ? 'text-red-600 font-semibold'
                                  : 'text-amber-700 dark:text-amber-400 font-semibold'
                            }
                          >
                            {b.status === 'checked_in'
                              ? 'Checked In'
                              : b.status === 'completed'
                                ? 'Completed'
                                : b.status === 'cancelled'
                                  ? 'Cancelled'
                                  : 'Booked'}
                          </span>
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5">
                        {b.status === 'booked' && (
                          <button
                            type="button"
                            onClick={() =>
                              handleQuickStatusUpdate(b, 'checked_in')
                            }
                            className="px-2.5 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer whitespace-nowrap"
                          >
                            Check In
                          </button>
                        )}
                        {b.status === 'checked_in' && (
                          <button
                            type="button"
                            onClick={() =>
                              handleQuickStatusUpdate(b, 'completed')
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                            <span>Complete</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            if (
                              confirm(
                                `Delete Sensory Garden booking for ${b.clientName}?`
                              )
                            ) {
                              onDeleteBooking(b.id);
                            }
                          }}
                          className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg cursor-pointer"
                          title="Delete booking"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {activeSubTab === 'pos_inventory' && (
        <SensoryPosInventory
          products={products}
          sales={posSales}
          guides={sensoryGuides}
          onCompleteSale={onCompletePosSale}
          onUpdateProduct={onUpdateProduct}
          onDeleteProduct={onDeleteProduct}
          onAddGuide={onAddGuide}
          onNotify={onNotify}
        />
      )}

      {activeSubTab === 'guides' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Tour Guide Weekly Attribution Ledger (Sunday – Saturday)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Shared sales are automatically split equally across all guides assigned to a tour or POS sale
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={selectedWeekKey}
                  onChange={(e) => setSelectedWeekKey(e.target.value)}
                  className="px-3 py-1.5 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                >
                  {availableWeeks.map((w) => (
                    <option key={w.weekKey} value={w.weekKey}>
                      {w.label}
                    </option>
                  ))}
                </select>

                <div ref={reportMenuRef} className="relative">
                  <button
                    type="button"
                    onClick={() => setIsReportMenuOpen((prev) => !prev)}
                    aria-haspopup="menu"
                    aria-expanded={isReportMenuOpen}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download Report</span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 transition-transform ${
                        isReportMenuOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  {isReportMenuOpen && (
                    <div
                      role="menu"
                      className="absolute right-0 mt-1.5 w-60 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg z-30 py-1.5 overflow-hidden"
                    >
                      <div className="px-3 py-1.5 border-b border-slate-100 dark:border-slate-800 text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        Sun–Sat Report ({selectedWeekInfo.sundayDate.slice(5)}–{selectedWeekInfo.saturdayDate.slice(5)})
                      </div>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={handleDownloadGuideReportPdf}
                        className="w-full px-3 py-2.5 text-left text-xs hover:bg-slate-50 dark:hover:bg-slate-800 flex items-start gap-2.5 transition-colors cursor-pointer"
                      >
                        <FileText className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                        <div>
                          <p className="font-semibold text-slate-900 dark:text-slate-100">
                            Download PDF Report
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            KPIs, leaderboard, products, payments & appendix
                          </p>
                        </div>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={handleDownloadGuideReportCsv}
                        className="w-full px-3 py-2.5 text-left text-xs hover:bg-slate-50 dark:hover:bg-slate-800 flex items-start gap-2.5 transition-colors cursor-pointer"
                      >
                        <FileSpreadsheet className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0 mt-0.5" />
                        <div>
                          <p className="font-semibold text-slate-900 dark:text-slate-100">
                            Download CSV Report
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            Full multi-section spreadsheet (KSH)
                          </p>
                        </div>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Selected-week KPI summary strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-100 dark:divide-slate-800 border-b border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/30">
              <div className="px-5 py-3">
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Weekly Revenue (KSH)
                </p>
                <p className="text-sm sm:text-base font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                  {formatKsh(weeklyGuideReport.kpis.totalRevenueKsh)}
                </p>
              </div>
              <div className="px-5 py-3">
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Direct Farm Tours
                </p>
                <p className="text-sm sm:text-base font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-0.5">
                  {formatKsh(weeklyGuideReport.kpis.directTourRevenueKsh)}{' '}
                  <span className="text-[11px] font-normal text-slate-500">
                    ({weeklyGuideReport.kpis.directTourCount})
                  </span>
                </p>
              </div>
              <div className="px-5 py-3">
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  POS Product Sales
                </p>
                <p className="text-sm sm:text-base font-bold font-mono tabular-nums text-teal-700 dark:text-teal-400 mt-0.5">
                  {formatKsh(weeklyGuideReport.kpis.posRevenueKsh)}{' '}
                  <span className="text-[11px] font-normal text-slate-500">
                    ({weeklyGuideReport.kpis.posUnitsSold} units)
                  </span>
                </p>
              </div>
              <div className="px-5 py-3">
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Guide Payout Basis
                </p>
                <p className="text-sm sm:text-base font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                  {formatKsh(weeklyGuideReport.kpis.totalAttributedPayoutKsh)}{' '}
                  <span className="text-[11px] font-normal text-slate-500">
                    ({weeklyGuideReport.kpis.totalSplitAssignments} split)
                  </span>
                </p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 bg-slate-50/70 dark:bg-slate-800/40">
                    <th className="py-3 px-4">Tour Guide</th>
                    <th className="py-3 px-4 text-right">Sensory Solo</th>
                    <th className="py-3 px-4 text-right">Sensory Split Share</th>
                    <th className="py-3 px-4 text-right">POS Product Share</th>
                    <th className="py-3 px-4 text-right">Assigned</th>
                    <th className="py-3 px-4 text-right">Split Count</th>
                    <th className="py-3 px-4 text-right">Total Weekly (KSH)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {guidePerformanceRows.map((row) => (
                    <tr
                      key={row.guideName}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                    >
                      <td className="py-3 px-4 font-semibold text-slate-900 dark:text-slate-100">
                        {row.guideName}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {formatKsh(row.sensoryTourSoloKsh)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {formatKsh(row.sensoryTourSplitKsh)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {formatKsh(row.posSalesKsh)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-500">
                        {row.tourAndSaleCount}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-500">
                        {row.splitCount}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400">
                        {formatKsh(row.totalAttributedKsh)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {activeSubTab === 'analytics' && (
        <SensoryGardenAnalytics
          bookings={bookings}
          posSales={posSales}
          products={products}
          guides={guides}
          onNotify={onNotify}
        />
      )}

      {activeSubTab === 'calendar' && (
        <GoogleCalendarPanel
          division="sensory_garden"
          currentUser={currentUser}
          accessToken={accessToken}
          onGoogleSignIn={onGoogleSignIn}
          onDirectGisSignIn={onDirectGisSignIn}
          isSigningIn={isSigningIn}
          authError={authError}
          calendarMapping={calendarMapping}
          onSaveCalendarMapping={onSaveCalendarMapping}
          sensoryBookings={bookings}
          ebikeBookings={ebikeBookings}
          onImportCalendarEvent={handleImportFromCalendar}
          onBookingCalendarLinked={async (_div, bookingId, eventId, calId) => {
            const target = bookings.find((b) => b.id === bookingId);
            if (!target) return;
            await onSaveBooking({
              ...target,
              googleCalendarEventId: eventId || undefined,
              googleCalendarId: calId || undefined,
            });
          }}
          onBookingCalendarUpdatedFromPull={async (_div, bookingId, updates) => {
            const target = bookings.find((b) => b.id === bookingId);
            if (!target) return;
            await onSaveBooking({
              ...target,
              visitDate: updates.dateStr,
              startTime: updates.startTime,
              endTime: updates.endTime,
            });
          }}
          onNotify={onNotify}
        />
      )}
    </div>
  );
};
