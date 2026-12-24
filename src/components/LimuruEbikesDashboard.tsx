import React, { useEffect, useMemo, useRef, useState } from 'react';
import ebikeHeroImg from '../assets/images/limuru_ebikes_tigoni_1797597942019.jpg';
import {
  AppUser,
  BookingStatus,
  EbikeBooking,
  EbikePackageId,
  ExperiencePaymentMethod,
  GoogleCalendarEvent,
  GuideProfile,
  SensoryGardenBooking,
  SensoryPosSale,
} from '../types';
import { EBIKE_PACKAGES } from '../data/experiencesCatalog';
import {
  buildLimuruEbikeReport,
  calculateEbikeBookingGuidePayouts,
  calculatePerGuideShare,
  computeGuidePerformance,
  exportLimuruEbikeReportCsv,
  exportLimuruEbikeReportPdf,
  formatKsh,
  getAvailableSunFriWeeks,
  getSundayToFridayWeekInfo,
  isEbikeTigoniPremiumGuide,
} from '../utils/experiencesLogic';
import { createGoogleCalendarEvent } from '../utils/googleCalendarSync';
import { CalendarMappingSettings } from '../utils/experiencesStorage';
import { EbikeSubTab } from './Navbar';
import { GuideSelector } from './GuideSelector';
import { LimuruEbikesAnalytics } from './LimuruEbikesAnalytics';
import { GoogleCalendarPanel } from './GoogleCalendarPanel';
import {
  BookingsCalendarPicker,
  formatDisplayDate,
} from './BookingsCalendarPicker';
import {
  Bike,
  Calendar,
  CheckCircle2,
  ChevronDown,
  Download,
  FileSpreadsheet,
  FileText,
  Link2,
  Search,
  Trash2,
  X,
} from 'lucide-react';

interface LimuruEbikesDashboardProps {
  activeSubTab: EbikeSubTab;
  onSubTabChange: (tab: EbikeSubTab) => void;
  ebikeBookings: EbikeBooking[];
  sensoryBookings: SensoryGardenBooking[];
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
  onSaveEbikeBooking: (
    booking: EbikeBooking,
    crossLinkedSensory?: SensoryGardenBooking
  ) => Promise<void>;
  onDeleteEbikeBooking: (booking: EbikeBooking) => Promise<void>;
  onAddGuide: (name: string) => Promise<void>;
  onNotify: (msg: string) => void;
}

export const LimuruEbikesDashboard: React.FC<LimuruEbikesDashboardProps> = ({
  activeSubTab,
  onSubTabChange,
  ebikeBookings,
  sensoryBookings,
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
  onSaveEbikeBooking,
  onDeleteEbikeBooking,
  onAddGuide,
  onNotify,
}) => {
  // Registration form state
  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const [rideDate, setRideDate] = useState(() =>
    new Date().toISOString().split('T')[0]
  );
  const [startTime, setStartTime] = useState('09:30');
  const [endTime, setEndTime] = useState('11:30');
  const [packageId, setPackageId] = useState<EbikePackageId>('in_farm_trail');
  const [participantsCount, setParticipantsCount] = useState<number>(2);
  const [assignedGuides, setAssignedGuides] = useState<string[]>(['Monari']);
  const [status, setStatus] = useState<BookingStatus>('checked_in');
  const [paymentMethod, setPaymentMethod] =
    useState<ExperiencePaymentMethod>('M-Pesa');
  const [notes, setNotes] = useState('');
  const [syncToCalendar, setSyncToCalendar] = useState<boolean>(true);
  const [importedCalendarEventId, setImportedCalendarEventId] = useState<
    string | undefined
  >(undefined);
  const [isSaving, setIsSaving] = useState(false);
  const [completedPopup, setCompletedPopup] = useState<{
    booking: EbikeBooking;
    calendarSynced: boolean;
    crossLinked: boolean;
  } | null>(null);

  useEffect(() => {
    if (!completedPopup) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCompletedPopup(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [completedPopup]);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedRideDate, setSelectedRideDate] = useState<string | null>(null);
  const [showBookingCalendar, setShowBookingCalendar] = useState<boolean>(true);
  const [calendarView, setCalendarView] = useState<{ year: number; month: number }>(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });

  // Weekly guide cycle filter (Sunday to Friday)
  const availableWeeks = useMemo(
    () => getAvailableSunFriWeeks(sensoryBookings, posSales, ebikeBookings),
    [sensoryBookings, posSales, ebikeBookings]
  );
  const [selectedWeekKey, setSelectedWeekKey] = useState<string>(
    () => getSundayToFridayWeekInfo(new Date().toISOString().split('T')[0]).weekKey
  );
  const [strictSunToFriOnly, setStrictSunToFriOnly] = useState<boolean>(true);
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

  const selectedPackage = useMemo(
    () =>
      EBIKE_PACKAGES.find((p) => p.id === packageId) || EBIKE_PACKAGES[0],
    [packageId]
  );

  const totalAmountKsh = useMemo(
    () => Math.max(1, participantsCount || 1) * selectedPackage.ratePerPersonKsh,
    [participantsCount, selectedPackage]
  );

  const ebikeGuides = useMemo(
    () =>
      guides.filter(
        (g) => g.isActive && g.divisions.includes('limuru_ebikes')
      ),
    [guides]
  );

  const guidePerformanceRows = useMemo(
    () =>
      computeGuidePerformance(
        ebikeGuides.map((g) => g.name),
        [],
        [],
        ebikeBookings,
        { weekKey: selectedWeekKey, strictSunToFriOnly }
      ),
    [ebikeGuides, ebikeBookings, selectedWeekKey, strictSunToFriOnly]
  );

  const weeklyGuideTotals = useMemo(
    () =>
      guidePerformanceRows.reduce(
        (acc, row) => ({
          ebikeSoloKsh: acc.ebikeSoloKsh + row.ebikeSoloKsh,
          ebikeSplitKsh: acc.ebikeSplitKsh + row.ebikeSplitKsh,
          rideCount: acc.rideCount + row.tourAndSaleCount,
          splitCount: acc.splitCount + row.splitCount,
          salesKsh: acc.salesKsh + row.totalAttributedKsh,
          guidePayKsh: acc.guidePayKsh + row.ebikeGuidePayKsh,
        }),
        {
          ebikeSoloKsh: 0,
          ebikeSplitKsh: 0,
          rideCount: 0,
          splitCount: 0,
          salesKsh: 0,
          guidePayKsh: 0,
        }
      ),
    [guidePerformanceRows]
  );

  const selectedWeekInfo = useMemo(
    () =>
      availableWeeks.find((w) => w.weekKey === selectedWeekKey) ||
      getSundayToFridayWeekInfo(selectedWeekKey),
    [availableWeeks, selectedWeekKey]
  );

  const weeklyEbikeReport = useMemo(
    () =>
      buildLimuruEbikeReport({
        weekInfo: selectedWeekInfo,
        strictSunToFriOnly,
        guideNames: ebikeGuides.map((g) => g.name),
        ebikeBookings,
      }),
    [selectedWeekInfo, strictSunToFriOnly, ebikeGuides, ebikeBookings]
  );

  const handleDownloadEbikeReportPdf = async () => {
    setIsReportMenuOpen(false);
    await exportLimuruEbikeReportPdf(weeklyEbikeReport);
    onNotify(`Downloaded Limuru E-Bikes PDF Report (${selectedWeekInfo.label}).`);
  };

  const handleDownloadEbikeReportCsv = () => {
    exportLimuruEbikeReportCsv(weeklyEbikeReport);
    setIsReportMenuOpen(false);
    onNotify(`Downloaded Limuru E-Bikes CSV Report (${selectedWeekInfo.label}).`);
  };

  const formGuidePayouts = useMemo(
    () => calculateEbikeBookingGuidePayouts(assignedGuides, packageId),
    [assignedGuides, packageId]
  );

  const summaryMetrics = useMemo(() => {
    const active = ebikeBookings.filter((b) => b.status !== 'cancelled');
    const revenue = active.reduce((acc, b) => acc + b.totalAmountKsh, 0);
    const riders = active.reduce((acc, b) => acc + b.participantsCount, 0);
    const comboRides = active.filter((b) => b.includesSensoryGardenTour).length;
    const checkedIn = active.filter(
      (b) => b.status === 'checked_in' || b.status === 'completed'
    ).length;
    return { revenue, riders, comboRides, checkedIn };
  }, [ebikeBookings]);

  const packageStats = useMemo(() => {
    const active = ebikeBookings.filter((b) => b.status !== 'cancelled');
    return EBIKE_PACKAGES.map((pkg) => {
      const matches = active.filter((b) => b.packageId === pkg.id);
      return {
        ...pkg,
        bookingsCount: matches.length,
        ridersCount: matches.reduce((acc, m) => acc + m.participantsCount, 0),
        revenueKsh: matches.reduce((acc, m) => acc + m.totalAmountKsh, 0),
      };
    });
  }, [ebikeBookings]);

  const bookingStatsByDate = useMemo(() => {
    const map: Record<string, { count: number; guests: number }> = {};
    ebikeBookings.forEach((b) => {
      if (b.status === 'cancelled' || !b.rideDate) return;
      const prev = map[b.rideDate] || { count: 0, guests: 0 };
      map[b.rideDate] = {
        count: prev.count + 1,
        guests: prev.guests + (b.participantsCount || 0),
      };
    });
    return map;
  }, [ebikeBookings]);

  const filteredBookings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return ebikeBookings.filter((b) => {
      if (selectedRideDate && b.rideDate !== selectedRideDate) return false;
      if (statusFilter !== 'all' && b.status !== statusFilter) return false;
      if (!q) return true;
      return (
        b.clientName.toLowerCase().includes(q) ||
        b.packageName.toLowerCase().includes(q) ||
        b.assignedGuides.join(' ').toLowerCase().includes(q)
      );
    });
  }, [ebikeBookings, searchQuery, statusFilter, selectedRideDate]);

  const selectedDaySummary = useMemo(() => {
    if (!selectedRideDate) return null;
    const activeForDay = ebikeBookings.filter(
      (b) => b.rideDate === selectedRideDate && b.status !== 'cancelled'
    );
    const totalRiders = activeForDay.reduce(
      (acc, b) => acc + (b.participantsCount || 0),
      0
    );
    const totalRevenueKsh = activeForDay.reduce(
      (acc, b) => acc + (b.totalAmountKsh || 0),
      0
    );
    return {
      count: activeForDay.length,
      totalRiders,
      totalRevenueKsh,
    };
  }, [ebikeBookings, selectedRideDate]);

  const handleSubmitBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientName.trim()) {
      onNotify('Enter the rider or group name.');
      return;
    }
    const count = Math.max(1, Math.floor(participantsCount || 1));
    if (assignedGuides.length === 0) {
      onNotify('Assign at least one guide for this ride.');
      return;
    }

    setIsSaving(true);
    try {
      const bookingId = `eb_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      let gcalEventId = importedCalendarEventId;
      let gcalId = importedCalendarEventId
        ? calendarMapping.ebikeCalendarId || 'primary'
        : undefined;

      if (syncToCalendar && accessToken && !gcalEventId) {
        try {
          const targetCal = calendarMapping.ebikeCalendarId || 'primary';
          const created = await createGoogleCalendarEvent(accessToken, targetCal, {
            summary: `[Limuru E-Bikes] ${clientName.trim()} · ${selectedPackage.name} (${count}x)`,
            location: 'Limuru E-Bikes Tigoni, Gathoni Park Farm, Tigoni',
            dateStr: rideDate,
            startTime,
            endTime,
            attendeeEmail: clientEmail.trim() || undefined,
            description: `Package: ${selectedPackage.name}\nParticipants: ${count}\nTotal: ${formatKsh(totalAmountKsh)}\nGuides: ${assignedGuides.join(', ')}\n${selectedPackage.includesSensoryGardenTour ? 'Cross-linked with Sensory Garden Farm Tour\n' : ''}${notes.trim()}`,
          });
          gcalEventId = created.id;
          gcalId = targetCal;
        } catch (calErr: any) {
          onNotify(
            `Saved ride booking locally, but Google Calendar sync skipped: ${calErr?.message || 'error'}`
          );
        }
      }

      const sensoryShareKsh = selectedPackage.includesSensoryGardenTour
        ? count * (selectedPackage.sensoryCrossLinkPerPersonKsh || 3000)
        : undefined;
      const linkedSensoryId = selectedPackage.includesSensoryGardenTour
        ? `sg_combo_${bookingId}`
        : undefined;

      const ebikeRecord: EbikeBooking = {
        id: bookingId,
        clientName: clientName.trim(),
        clientPhone: clientPhone.trim() || undefined,
        clientEmail: clientEmail.trim() || undefined,
        rideDate,
        startTime,
        endTime,
        packageId: selectedPackage.id,
        packageName: selectedPackage.name,
        ratePerPersonKsh: selectedPackage.ratePerPersonKsh,
        participantsCount: count,
        totalAmountKsh,
        includesSensoryGardenTour: selectedPackage.includesSensoryGardenTour,
        linkedSensoryBookingId: linkedSensoryId,
        sensoryCrossLinkShareKsh: sensoryShareKsh,
        assignedGuides,
        perGuideShareKsh: calculatePerGuideShare(totalAmountKsh, assignedGuides),
        status,
        paymentMethod,
        googleCalendarEventId: gcalEventId,
        googleCalendarId: gcalId,
        notes: notes.trim() || undefined,
        createdAtMs: Date.now(),
      };

      let crossLinkedSensory: SensoryGardenBooking | undefined;
      if (selectedPackage.includesSensoryGardenTour && linkedSensoryId) {
        crossLinkedSensory = {
          id: linkedSensoryId,
          clientName: `${clientName.trim()} (E-Bike Combo)`,
          clientPhone: clientPhone.trim() || undefined,
          clientEmail: clientEmail.trim() || undefined,
          visitDate: rideDate,
          startTime,
          endTime,
          residencyStatus: 'non_resident',
          adultsCount: count,
          teensCount: 0,
          childrenCount: 0,
          totalGuests: count,
          totalAmountKsh: sensoryShareKsh || 0,
          assignedGuides,
          perGuideShareKsh: calculatePerGuideShare(
            sensoryShareKsh || 0,
            assignedGuides
          ),
          status,
          paymentMethod,
          source: 'ebike_combo',
          linkedEbikeBookingId: bookingId,
          googleCalendarEventId: gcalEventId,
          googleCalendarId: gcalId,
          notes: `Auto-linked from Limuru E-Bikes package: ${selectedPackage.name}`,
          createdAtMs: Date.now(),
        };
      }

      await onSaveEbikeBooking(ebikeRecord, crossLinkedSensory);
      setCompletedPopup({
        booking: ebikeRecord,
        calendarSynced: Boolean(gcalEventId),
        crossLinked: Boolean(crossLinkedSensory),
      });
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
    booking: EbikeBooking,
    nextStatus: BookingStatus
  ) => {
    const updated: EbikeBooking = { ...booking, status: nextStatus };
    let linkedSensoryUpdate: SensoryGardenBooking | undefined;
    if (booking.linkedSensoryBookingId) {
      const match = sensoryBookings.find(
        (s) => s.id === booking.linkedSensoryBookingId
      );
      if (match) {
        linkedSensoryUpdate = { ...match, status: nextStatus };
      }
    }
    await onSaveEbikeBooking(updated, linkedSensoryUpdate);
  };

  const handleImportFromCalendar = (ev: GoogleCalendarEvent) => {
    setClientName(ev.summary.replace(/^\[Limuru E-Bikes\]\s*/i, ''));
    setRideDate(ev.dateStr);
    setStartTime(ev.startTime);
    setEndTime(ev.endTime);
    setNotes(ev.description || '');
    setImportedCalendarEventId(ev.id);
    setStatus('booked');
    onSubTabChange('bookings');
    onNotify(`Loaded "${ev.summary}" into Limuru E-Bikes booking form.`);
  };

  return (
    <div className="space-y-6">
      {/* Editorial Hero Banner */}
      <div className="relative rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-900 min-h-[156px]">
        <img
          src={ebikeHeroImg}
          alt="Electric mountain bikes along a Tigoni tea estate trail in Limuru Kenya"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-55"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-slate-950/90 via-slate-950/70 to-slate-950/35" />
        <div className="relative p-6 sm:p-8 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="space-y-1.5 max-w-2xl">
            <div className="flex items-center gap-2 text-xs text-sky-300 font-medium">
              <Bike className="w-3.5 h-3.5" />
              <span>Limuru E-Bikes Tigoni · Flat-Rate Trail Packages</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
              Limuru E-Bikes Rides & Trail Check-In
            </h1>
            <p className="text-xs sm:text-sm text-slate-300">
              Flat-rate packages for Residents & Non-Residents, automatic cross-linking with Sensory Garden Farm Tours, dedicated E-Bike guide attribution, and Google Calendar two-way sync.
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 lg:gap-6 shrink-0 text-white border-t lg:border-t-0 lg:border-l border-white/15 pt-4 lg:pt-0 lg:pl-6">
            <div>
              <p className="text-[11px] text-slate-300">E-Bike Revenue</p>
              <p className="text-base sm:text-lg font-bold font-mono tabular-nums">
                {formatKsh(summaryMetrics.revenue)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-300">Total Riders</p>
              <p className="text-base sm:text-lg font-bold font-mono tabular-nums">
                {summaryMetrics.riders}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-300">Combo Tours Linked</p>
              <p className="text-base sm:text-lg font-bold font-mono tabular-nums">
                {summaryMetrics.comboRides}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-300">Checked-In Rides</p>
              <p className="text-base sm:text-lg font-bold font-mono tabular-nums">
                {summaryMetrics.checkedIn}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Sub-Tabs */}
      {activeSubTab === 'bookings' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Registration & Check-In Form (5 cols) */}
          <form
            onSubmit={handleSubmitBooking}
            className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
          >
            <div className="border-b border-slate-100 dark:border-slate-800 pb-3">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Rider Registration & Check-In
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Flat-rate KSH packages for both Residents & Non-Residents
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
                  placeholder="e.g. Brian Mwangi & Friends"
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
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
                    placeholder="rider@example.com"
                    className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Ride Date
                  </label>
                  <input
                    type="date"
                    required
                    value={rideDate}
                    onChange={(e) => setRideDate(e.target.value)}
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

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Tour Package (Flat Rate)
                </label>
                <select
                  value={packageId}
                  onChange={(e) =>
                    setPackageId(e.target.value as EbikePackageId)
                  }
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                >
                  {EBIKE_PACKAGES.map((pkg) => (
                    <option key={pkg.id} value={pkg.id}>
                      {pkg.name} — {formatKsh(pkg.ratePerPersonKsh)} / person
                    </option>
                  ))}
                </select>
                {selectedPackage.includesSensoryGardenTour && (
                  <p className="mt-1.5 text-[11px] text-sky-700 dark:text-sky-400 flex items-center gap-1.5">
                    <Link2 className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      Cross-links attendance and KSH 3,000/person tour share automatically with Sensory Garden Kenya.
                    </span>
                  </p>
                )}
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Participants
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={200}
                    required
                    value={participantsCount}
                    onChange={(e) =>
                      setParticipantsCount(Number(e.target.value))
                    }
                    className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Status
                  </label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as BookingStatus)}
                    className="w-full px-2.5 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                  >
                    <option value="checked_in">Checked In</option>
                    <option value="booked">Booked</option>
                    <option value="completed">Completed</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Payment
                  </label>
                  <select
                    value={paymentMethod}
                    onChange={(e) =>
                      setPaymentMethod(e.target.value as ExperiencePaymentMethod)
                    }
                    className="w-full px-2.5 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                  >
                    <option value="M-Pesa">M-Pesa</option>
                    <option value="Cash">Cash</option>
                    <option value="Card">Card</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="Pending">Pending</option>
                  </select>
                </div>
              </div>

              <GuideSelector
                guides={ebikeGuides}
                selectedGuides={assignedGuides}
                onChangeSelected={setAssignedGuides}
                totalAmountKsh={totalAmountKsh}
                onAddGuide={onAddGuide}
                label="Assign E-Bike Guide(s)"
              />

              {formGuidePayouts.payouts.length > 0 && (
                <div className="px-3 py-2 rounded-lg bg-sky-50/80 dark:bg-sky-950/35 border border-sky-200/80 dark:border-sky-900/60 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="text-sky-900 dark:text-sky-200 font-medium">
                    Guide Pay ({selectedPackage.name}):{' '}
                    {formGuidePayouts.payouts
                      .map((p) => `${p.guideName} ${formatKsh(p.amountKsh)}`)
                      .join(' · ')}
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-sky-800 dark:text-sky-300">
                    Total Pay: {formatKsh(formGuidePayouts.totalPayKsh)}
                  </span>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Ride Notes (Helmet sizes, bike frames, tea stop)
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional operational notes..."
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
                <input
                  type="checkbox"
                  checked={syncToCalendar}
                  onChange={(e) => setSyncToCalendar(e.target.checked)}
                  className="rounded border-slate-300 text-emerald-700"
                />
                <span>
                  Sync to Google Calendar{' '}
                  {accessToken ? '(Ready)' : '(Connect Google in Calendar tab)'}
                </span>
              </label>

              <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex items-center justify-between">
                <div className="text-xs text-slate-600 dark:text-slate-300">
                  <p className="font-medium">{selectedPackage.name}</p>
                  <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                    {participantsCount} × {formatKsh(selectedPackage.ratePerPersonKsh)}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-[11px] text-slate-500">Total Fee</p>
                  <p className="text-lg font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                    {formatKsh(totalAmountKsh)}
                  </p>
                </div>
              </div>

              <button
                type="submit"
                disabled={isSaving}
                className="w-full py-2.5 px-4 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
              >
                <Bike className="w-4 h-4" />
                <span>
                  {isSaving ? 'Saving Booking...' : 'Save E-Bike Booking'}
                </span>
              </button>
            </div>
          </form>

          {/* E-Bike Bookings Ledger (7 cols) */}
          <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  E-Bike Trail Bookings & Check-Ins
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Manage ride schedules, guide splits, and Sensory Garden combo cross-links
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
                    placeholder="Search rider or package..."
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
                selectedDate={selectedRideDate}
                onSelectDate={(dateStr) => setSelectedRideDate(dateStr)}
                viewYear={calendarView.year}
                viewMonth={calendarView.month}
                onChangeMonth={(year, month) => setCalendarView({ year, month })}
                statsByDate={bookingStatsByDate}
              />
            )}

            {selectedRideDate && selectedDaySummary && (
              <div className="px-5 py-2.5 bg-emerald-50/60 dark:bg-emerald-950/30 border-b border-emerald-100 dark:border-emerald-900/50 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2 text-emerald-950 dark:text-emerald-200">
                  <span className="font-semibold">
                    {formatDisplayDate(selectedRideDate)}
                  </span>
                  <span aria-hidden="true" className="text-emerald-600/60">·</span>
                  <span className="font-mono tabular-nums">
                    {selectedDaySummary.count} booking{selectedDaySummary.count === 1 ? '' : 's'}
                  </span>
                  <span aria-hidden="true" className="text-emerald-600/60">·</span>
                  <span className="font-mono tabular-nums">
                    {selectedDaySummary.totalRiders} rider{selectedDaySummary.totalRiders === 1 ? '' : 's'}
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
                      setRideDate(selectedRideDate);
                      onNotify(`Registration form date set to ${formatDisplayDate(selectedRideDate)}.`);
                    }}
                    className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300 hover:underline cursor-pointer"
                  >
                    Use date in form
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedRideDate(null)}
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
                  {selectedRideDate
                    ? `No riders registered for ${formatDisplayDate(selectedRideDate)}`
                    : 'No Limuru E-Bikes bookings yet'}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {selectedRideDate
                    ? 'Select another highlighted day on the calendar or view all registered dates.'
                    : 'Use the registration form on the left to book a trail ride or import an appointment from Google Calendar.'}
                </p>
                {selectedRideDate && (
                  <div className="flex items-center justify-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setRideDate(selectedRideDate)}
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer"
                    >
                      Register for This Day
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedRideDate(null)}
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
                          · {b.rideDate} ({b.startTime}–{b.endTime})
                        </span>
                        {b.googleCalendarEventId && (
                          <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 dark:text-emerald-400">
                            · <Calendar className="w-3 h-3" /> Synced
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                        <span className="font-medium text-slate-800 dark:text-slate-200">
                          {b.packageName}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {b.participantsCount} rider(s)
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          Guides: {b.assignedGuides.join(' & ')}
                          {b.assignedGuides.length > 1 &&
                            ` (${formatKsh(b.perGuideShareKsh)} ea)`}
                        </span>
                        {b.assignedGuides.length > 0 && b.status !== 'cancelled' && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums text-sky-700 dark:text-sky-400 font-medium">
                              Ride Pay:{' '}
                              {formatKsh(
                                calculateEbikeBookingGuidePayouts(
                                  b.assignedGuides,
                                  b.packageId
                                ).totalPayKsh
                              )}
                            </span>
                          </>
                        )}
                        {b.includesSensoryGardenTour && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-sky-700 dark:text-sky-400 font-medium">
                              Cross-linked to Sensory Garden
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                      <div className="text-right">
                        <p className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                          {formatKsh(b.totalAmountKsh)}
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
                                `Delete E-Bike booking for ${b.clientName}?`
                              )
                            ) {
                              onDeleteEbikeBooking(b);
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

      {activeSubTab === 'packages' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {packageStats.map((pkg) => (
            <div
              key={pkg.id}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Flat Rate (Residents & Non-Residents) · {pkg.durationLabel}
                    </p>
                    <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                      {pkg.name}
                    </h3>
                  </div>
                  <span className="text-sm font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                    {formatKsh(pkg.ratePerPersonKsh)}
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {pkg.description}
                </p>
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  {pkg.ridersCount} riders · {formatKsh(pkg.revenueKsh)}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setPackageId(pkg.id);
                    onSubTabChange('bookings');
                  }}
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg whitespace-nowrap cursor-pointer"
                >
                  Book Package
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {activeSubTab === 'guides' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Limuru E-Bikes Guide Pay & Sales Attribution (Sunday – Friday)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Standard pay: <strong className="text-slate-700 dark:text-slate-200">KSH 250 / ride</strong> for all guides · <strong className="text-slate-700 dark:text-slate-200">Okoth & Monari</strong>: KSH 250 on In-Farm Trail / <strong className="text-sky-700 dark:text-sky-400">KSH 500 on Tigoni Trail</strong>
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
              <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={strictSunToFriOnly}
                  onChange={(e) => setStrictSunToFriOnly(e.target.checked)}
                  className="rounded border-slate-300 text-emerald-700"
                />
                <span>Strict Sun–Fri only</span>
              </label>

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
                      Sun–Fri Report ({selectedWeekInfo.sundayDate.slice(5)}–{selectedWeekInfo.fridayDate.slice(5)})
                    </div>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleDownloadEbikeReportPdf}
                      className="w-full px-3 py-2.5 text-left text-xs hover:bg-slate-50 dark:hover:bg-slate-800 flex items-start gap-2.5 transition-colors cursor-pointer"
                    >
                      <FileText className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                      <div>
                        <p className="font-semibold text-slate-900 dark:text-slate-100">
                          Download PDF Report
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Logo, KPIs, guide pay, packages & appendix
                        </p>
                      </div>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleDownloadEbikeReportCsv}
                      className="w-full px-3 py-2.5 text-left text-xs hover:bg-slate-50 dark:hover:bg-slate-800 flex items-start gap-2.5 transition-colors cursor-pointer"
                    >
                      <FileSpreadsheet className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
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
                Weekly Ride Revenue
              </p>
              <p className="text-sm sm:text-base font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                {formatKsh(weeklyEbikeReport.kpis.totalRevenueKsh)}
              </p>
            </div>
            <div className="px-5 py-3">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Bookings & Riders
              </p>
              <p className="text-sm sm:text-base font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-0.5">
                {weeklyEbikeReport.kpis.bookingsCount}{' '}
                <span className="text-[11px] font-normal text-slate-500">
                  ({weeklyEbikeReport.kpis.totalRiders} riders)
                </span>
              </p>
            </div>
            <div className="px-5 py-3">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Total Guide Ride Pay
              </p>
              <p className="text-sm sm:text-base font-bold font-mono tabular-nums text-sky-700 dark:text-sky-400 mt-0.5">
                {formatKsh(weeklyEbikeReport.kpis.totalGuidePayKsh)}
              </p>
            </div>
            <div className="px-5 py-3">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Assignments & Splits
              </p>
              <p className="text-sm sm:text-base font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                {weeklyEbikeReport.kpis.totalGuideAssignments}{' '}
                <span className="text-[11px] font-normal text-slate-500">
                  ({weeklyEbikeReport.kpis.totalSplitAssignments} split)
                </span>
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 bg-slate-50/70 dark:bg-slate-800/40">
                  <th className="py-3 px-4">E-Bike Guide</th>
                  <th className="py-3 px-4 text-right">E-Bikes Solo</th>
                  <th className="py-3 px-4 text-right">E-Bikes Split Share</th>
                  <th className="py-3 px-4 text-right">Assigned Rides</th>
                  <th className="py-3 px-4 text-right">Split Count</th>
                  <th className="py-3 px-4 text-right">Total Sales (KSH)</th>
                  <th className="py-3 px-4 text-right">Guide Pay (KSH)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {guidePerformanceRows.map((row) => (
                  <tr
                    key={row.guideName}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                  >
                    <td className="py-3 px-4 font-semibold text-slate-900 dark:text-slate-100">
                      <span>{row.guideName}</span>
                      {isEbikeTigoniPremiumGuide(row.guideName) && (
                        <span className="ml-2 text-[10px] font-medium px-1.5 py-0.5 rounded bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300">
                          Tigoni KSH 500
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {formatKsh(row.ebikeSoloKsh)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {formatKsh(row.ebikeSplitKsh)}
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
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-sky-700 dark:text-sky-400">
                      {formatKsh(row.ebikeGuidePayKsh)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/50 font-bold">
                  <td className="py-3 px-4 text-slate-900 dark:text-slate-100">
                    Weekly Total
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">
                    {formatKsh(weeklyGuideTotals.ebikeSoloKsh)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">
                    {formatKsh(weeklyGuideTotals.ebikeSplitKsh)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                    {weeklyGuideTotals.rideCount}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                    {weeklyGuideTotals.splitCount}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                    {formatKsh(weeklyGuideTotals.salesKsh)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-sky-700 dark:text-sky-400">
                    {formatKsh(weeklyGuideTotals.guidePayKsh)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {activeSubTab === 'analytics' && (
        <LimuruEbikesAnalytics
          ebikeBookings={ebikeBookings}
          guides={guides}
          onNotify={onNotify}
        />
      )}

      {activeSubTab === 'calendar' && (
        <GoogleCalendarPanel
          division="limuru_ebikes"
          currentUser={currentUser}
          accessToken={accessToken}
          onGoogleSignIn={onGoogleSignIn}
          onDirectGisSignIn={onDirectGisSignIn}
          isSigningIn={isSigningIn}
          authError={authError}
          calendarMapping={calendarMapping}
          onSaveCalendarMapping={onSaveCalendarMapping}
          sensoryBookings={sensoryBookings}
          ebikeBookings={ebikeBookings}
          onImportCalendarEvent={handleImportFromCalendar}
          onBookingCalendarLinked={async (_div, bookingId, eventId, calId) => {
            const target = ebikeBookings.find((b) => b.id === bookingId);
            if (!target) return;
            await onSaveEbikeBooking({
              ...target,
              googleCalendarEventId: eventId || undefined,
              googleCalendarId: calId || undefined,
            });
          }}
          onBookingCalendarUpdatedFromPull={async (_div, bookingId, updates) => {
            const target = ebikeBookings.find((b) => b.id === bookingId);
            if (!target) return;
            await onSaveEbikeBooking({
              ...target,
              rideDate: updates.dateStr,
              startTime: updates.startTime,
              endTime: updates.endTime,
            });
          }}
          onNotify={onNotify}
        />
      )}

      {/* Registration Complete Pop-up Modal */}
      {completedPopup && (() => {
        const b = completedPopup.booking;
        const payoutInfo = calculateEbikeBookingGuidePayouts(
          b.assignedGuides,
          b.packageId
        );
        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="ebike-reg-complete-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
            onClick={() => setCompletedPopup(null)}
          >
            <div
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl max-w-md w-full overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="bg-emerald-700 text-white px-6 py-5 flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-full bg-white/15 flex items-center justify-center shrink-0">
                    <CheckCircle2 className="w-6 h-6 text-white" />
                  </div>
                  <div>
                    <h3
                      id="ebike-reg-complete-title"
                      className="text-lg font-bold leading-tight"
                    >
                      Registration Complete
                    </h3>
                    <p className="text-xs text-emerald-100 mt-0.5">
                      Booking saved and updated in real time across the system.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setCompletedPopup(null)}
                  className="p-1 text-emerald-100 hover:text-white rounded-lg cursor-pointer"
                  aria-label="Close confirmation popup"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-6 space-y-4">
                <div className="space-y-2.5 text-xs">
                  <div className="flex items-center justify-between gap-3 pb-2 border-b border-slate-100 dark:border-slate-800">
                    <span className="text-slate-500 dark:text-slate-400">
                      Client / Group
                    </span>
                    <span className="font-semibold text-slate-900 dark:text-slate-100 text-right">
                      {b.clientName}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3 pb-2 border-b border-slate-100 dark:border-slate-800">
                    <span className="text-slate-500 dark:text-slate-400">
                      Package
                    </span>
                    <span className="font-medium text-slate-800 dark:text-slate-200 text-right">
                      {b.packageName}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3 pb-2 border-b border-slate-100 dark:border-slate-800">
                    <span className="text-slate-500 dark:text-slate-400">
                      Schedule
                    </span>
                    <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                      {b.rideDate} · {b.startTime}–{b.endTime}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3 pb-2 border-b border-slate-100 dark:border-slate-800">
                    <span className="text-slate-500 dark:text-slate-400">
                      Riders & Payment
                    </span>
                    <span className="text-slate-800 dark:text-slate-200 font-medium">
                      {b.participantsCount} rider(s) · {b.paymentMethod}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3 pb-2 border-b border-slate-100 dark:border-slate-800">
                    <span className="text-slate-500 dark:text-slate-400">
                      Guide Ride Pay
                    </span>
                    <span className="font-mono tabular-nums text-sky-700 dark:text-sky-400 font-semibold text-right">
                      {payoutInfo.payouts
                        .map((p) => `${p.guideName} ${formatKsh(p.amountKsh)}`)
                        .join(' · ')}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3 pt-1">
                    <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Total Fee
                    </span>
                    <span className="text-lg font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                      {formatKsh(b.totalAmountKsh)}
                    </span>
                  </div>
                </div>

                {(completedPopup.crossLinked || completedPopup.calendarSynced) && (
                  <div className="space-y-1.5 text-[11px] bg-slate-50 dark:bg-slate-800/70 rounded-lg p-3 border border-slate-200 dark:border-slate-700">
                    {completedPopup.crossLinked && (
                      <p className="flex items-center gap-1.5 text-sky-700 dark:text-sky-400 font-medium">
                        <Link2 className="w-3.5 h-3.5 shrink-0" />
                        <span>Cross-linked with Sensory Garden Farm Tour</span>
                      </p>
                    )}
                    {completedPopup.calendarSynced && (
                      <p className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-medium">
                        <Calendar className="w-3.5 h-3.5 shrink-0" />
                        <span>Synced to Google Calendar</span>
                      </p>
                    )}
                  </div>
                )}

                <div className="flex items-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setCompletedPopup(null);
                      onSubTabChange('guides');
                    }}
                    className="flex-1 py-2.5 px-3 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                  >
                    View Guide Pay
                  </button>
                  <button
                    type="button"
                    onClick={() => setCompletedPopup(null)}
                    className="flex-1 py-2.5 px-4 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer"
                  >
                    Done
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
