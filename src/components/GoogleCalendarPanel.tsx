import React, { useEffect, useState } from 'react';
import {
  AppUser,
  EbikeBooking,
  GoogleCalendarEvent,
  GoogleCalendarInfo,
  SensoryGardenBooking,
} from '../types';
import { GoogleSignInButton } from './GoogleSignInButton';
import {
  CalendarMappingSettings,
} from '../utils/experiencesStorage';
import {
  createGoogleCalendarEvent,
  deleteGoogleCalendarEvent,
  fetchGoogleCalendarEvents,
  listGoogleCalendars,
  updateGoogleCalendarEvent,
} from '../utils/googleCalendarSync';
import { getFullBrowserTabUrl, isRunningInIframe } from '../utils/googleAuth';
import {
  Calendar,
  RefreshCw,
  ExternalLink,
  Upload,
  Trash2,
  AlertTriangle,
  Check,
  ArrowDownToLine,
} from 'lucide-react';
import {
  formatKsh,
  formatSensoryResidencySummary,
} from '../utils/experiencesLogic';

interface GoogleCalendarPanelProps {
  division: 'sensory_garden' | 'limuru_ebikes';
  currentUser: AppUser | null;
  accessToken: string | null;
  onGoogleSignIn: () => void;
  onDirectGisSignIn: () => void;
  isSigningIn?: boolean;
  authError?: string | null;
  calendarMapping: CalendarMappingSettings;
  onSaveCalendarMapping: (next: CalendarMappingSettings) => void;
  sensoryBookings: SensoryGardenBooking[];
  ebikeBookings: EbikeBooking[];
  onImportCalendarEvent: (ev: GoogleCalendarEvent) => void;
  onBookingCalendarLinked: (
    division: 'sensory_garden' | 'limuru_ebikes',
    bookingId: string,
    eventId: string,
    calendarId: string
  ) => Promise<void>;
  onBookingCalendarUpdatedFromPull?: (
    division: 'sensory_garden' | 'limuru_ebikes',
    bookingId: string,
    updates: { dateStr: string; startTime: string; endTime: string }
  ) => Promise<void>;
  onNotify: (msg: string) => void;
}

interface PendingMutationConfirm {
  type: 'update' | 'delete';
  eventTitle: string;
  calendarId: string;
  eventId: string;
  bookingId: string;
  details: string;
  onConfirm: () => Promise<void>;
}

export const GoogleCalendarPanel: React.FC<GoogleCalendarPanelProps> = ({
  division,
  currentUser,
  accessToken,
  onGoogleSignIn,
  onDirectGisSignIn,
  isSigningIn = false,
  authError,
  calendarMapping,
  onSaveCalendarMapping,
  sensoryBookings,
  ebikeBookings,
  onImportCalendarEvent,
  onBookingCalendarLinked,
  onBookingCalendarUpdatedFromPull,
  onNotify,
}) => {
  const [calendars, setCalendars] = useState<GoogleCalendarInfo[]>([]);
  const [events, setEvents] = useState<GoogleCalendarEvent[]>([]);
  const [isLoadingEvents, setIsLoadingEvents] = useState(false);
  const [calendarError, setCalendarError] = useState<string | null>(null);
  const [pendingConfirm, setPendingConfirm] =
    useState<PendingMutationConfirm | null>(null);
  const [isMutating, setIsMutating] = useState(false);

  const activeCalendarId =
    division === 'sensory_garden'
      ? calendarMapping.sensoryCalendarId || 'primary'
      : calendarMapping.ebikeCalendarId || 'primary';

  const divisionBookings =
    division === 'sensory_garden' ? sensoryBookings : ebikeBookings;

  const loadCalendarData = async (calIdOverride?: string) => {
    if (!accessToken) return;
    const targetCalId = calIdOverride || activeCalendarId;
    setIsLoadingEvents(true);
    setCalendarError(null);
    try {
      const [calList, evList] = await Promise.all([
        listGoogleCalendars(accessToken),
        fetchGoogleCalendarEvents(accessToken, targetCalId),
      ]);
      setCalendars(calList);
      setEvents(evList);
    } catch (err: any) {
      if (err?.message === '401_UNAUTHORIZED') {
        setCalendarError(
          'Your Google Calendar session expired. Click Sign in with Google below to refresh access.'
        );
      } else {
        setCalendarError(err?.message || 'Unable to load Google Calendar data.');
      }
    } finally {
      setIsLoadingEvents(false);
    }
  };

  useEffect(() => {
    if (accessToken) {
      loadCalendarData();
    } else {
      setCalendars([]);
      setEvents([]);
    }
  }, [accessToken, activeCalendarId]);

  const handleCalendarChange = (newCalId: string) => {
    const selected = calendars.find((c) => c.id === newCalId);
    const next: CalendarMappingSettings =
      division === 'sensory_garden'
        ? {
            ...calendarMapping,
            sensoryCalendarId: newCalId,
            sensoryCalendarName: selected?.summary || newCalId,
          }
        : {
            ...calendarMapping,
            ebikeCalendarId: newCalId,
            ebikeCalendarName: selected?.summary || newCalId,
          };
    onSaveCalendarMapping(next);
    loadCalendarData(newCalId);
  };

  const buildEventPayloadFromBooking = (
    b: SensoryGardenBooking | EbikeBooking
  ) => {
    if (division === 'sensory_garden') {
      const sg = b as SensoryGardenBooking;
      return {
        summary: `[Sensory Garden] ${sg.clientName} (${sg.totalGuests} guests)`,
        location: 'Sensory Garden Kenya, Gathoni Park Farm, Limuru',
        dateStr: sg.visitDate,
        startTime: sg.startTime,
        endTime: sg.endTime,
        attendeeEmail: sg.clientEmail,
        description: [
          `Client: ${sg.clientName}`,
          sg.clientPhone ? `Phone: ${sg.clientPhone}` : '',
          `Residency: ${formatSensoryResidencySummary(sg).label}`,
          `Guests: ${formatSensoryResidencySummary(sg).detail} (${sg.totalGuests} total)`,
          `Total Fee: ${formatKsh(sg.totalAmountKsh)} (${sg.paymentMethod})`,
          `Guides: ${sg.assignedGuides.join(', ')}`,
          `Status: ${sg.status}`,
          sg.notes ? `Notes: ${sg.notes}` : '',
        ]
          .filter(Boolean)
          .join('\n'),
      };
    } else {
      const eb = b as EbikeBooking;
      return {
        summary: `[Limuru E-Bikes] ${eb.clientName} · ${eb.packageName} (${eb.participantsCount}x)`,
        location: 'Limuru E-Bikes Tigoni, Gathoni Park Farm, Tigoni',
        dateStr: eb.rideDate,
        startTime: eb.startTime,
        endTime: eb.endTime,
        attendeeEmail: eb.clientEmail,
        description: [
          `Client: ${eb.clientName}`,
          eb.clientPhone ? `Phone: ${eb.clientPhone}` : '',
          `Package: ${eb.packageName}`,
          `Participants: ${eb.participantsCount}`,
          `Total Fee: ${formatKsh(eb.totalAmountKsh)} (${eb.paymentMethod})`,
          eb.includesSensoryGardenTour
            ? 'Includes Sensory Garden Farm Tour (Cross-linked)'
            : '',
          `Guides: ${eb.assignedGuides.join(', ')}`,
          `Status: ${eb.status}`,
          eb.notes ? `Notes: ${eb.notes}` : '',
        ]
          .filter(Boolean)
          .join('\n'),
      };
    }
  };

  const handlePushNewToCalendar = async (
    b: SensoryGardenBooking | EbikeBooking
  ) => {
    if (!accessToken) {
      onNotify('Please sign in with Google Calendar first.');
      return;
    }
    setIsMutating(true);
    try {
      const payload = buildEventPayloadFromBooking(b);
      const created = await createGoogleCalendarEvent(
        accessToken,
        activeCalendarId,
        payload
      );
      await onBookingCalendarLinked(division, b.id, created.id, activeCalendarId);
      await loadCalendarData();
      onNotify(`Created Google Calendar event for ${b.clientName}`);
    } catch (err: any) {
      onNotify(err?.message || 'Failed to create Google Calendar event.');
    } finally {
      setIsMutating(false);
    }
  };

  const requestUpdateCalendarEvent = (
    b: SensoryGardenBooking | EbikeBooking
  ) => {
    if (!accessToken || !b.googleCalendarEventId) return;
    const calId = b.googleCalendarId || activeCalendarId;
    const payload = buildEventPayloadFromBooking(b);
    setPendingConfirm({
      type: 'update',
      eventTitle: payload.summary,
      calendarId: calId,
      eventId: b.googleCalendarEventId,
      bookingId: b.id,
      details: `Update event date/time to ${payload.dateStr} (${payload.startTime}–${payload.endTime}) and sync updated guest/guide details in Google Calendar?`,
      onConfirm: async () => {
        await updateGoogleCalendarEvent(
          accessToken,
          calId,
          b.googleCalendarEventId!,
          payload
        );
        await loadCalendarData();
        onNotify(`Updated Google Calendar event for ${b.clientName}`);
      },
    });
  };

  const requestDeleteCalendarEvent = (
    b: SensoryGardenBooking | EbikeBooking
  ) => {
    if (!accessToken || !b.googleCalendarEventId) return;
    const calId = b.googleCalendarId || activeCalendarId;
    setPendingConfirm({
      type: 'delete',
      eventTitle: `${b.clientName} (${division === 'sensory_garden' ? (b as SensoryGardenBooking).visitDate : (b as EbikeBooking).rideDate})`,
      calendarId: calId,
      eventId: b.googleCalendarEventId,
      bookingId: b.id,
      details:
        'Remove this linked booking event from Google Calendar? The local farm ledger record will remain unless deleted separately.',
      onConfirm: async () => {
        await deleteGoogleCalendarEvent(
          accessToken,
          calId,
          b.googleCalendarEventId!
        );
        await onBookingCalendarLinked(division, b.id, '', '');
        await loadCalendarData();
        onNotify(`Removed Google Calendar event for ${b.clientName}`);
      },
    });
  };

  const handleTwoWayPullSync = async () => {
    if (!accessToken || !onBookingCalendarUpdatedFromPull) {
      await loadCalendarData();
      return;
    }
    setIsLoadingEvents(true);
    try {
      const evList = await fetchGoogleCalendarEvents(accessToken, activeCalendarId);
      setEvents(evList);
      let updatedCount = 0;
      for (const ev of evList) {
        const match = divisionBookings.find(
          (b) => b.googleCalendarEventId === ev.id
        );
        if (match) {
          const curDate =
            division === 'sensory_garden'
              ? (match as SensoryGardenBooking).visitDate
              : (match as EbikeBooking).rideDate;
          if (
            curDate !== ev.dateStr ||
            match.startTime !== ev.startTime ||
            match.endTime !== ev.endTime
          ) {
            await onBookingCalendarUpdatedFromPull(division, match.id, {
              dateStr: ev.dateStr,
              startTime: ev.startTime,
              endTime: ev.endTime,
            });
            updatedCount += 1;
          }
        }
      }
      onNotify(
        updatedCount > 0
          ? `Two-way sync complete: updated ${updatedCount} booking(s) from Google Calendar.`
          : `Calendar refreshed (${evList.length} live event(s) fetched).`
      );
    } catch (err: any) {
      setCalendarError(err?.message || 'Two-way pull sync failed.');
    } finally {
      setIsLoadingEvents(false);
    }
  };

  if (!accessToken) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8">
        <div className="max-w-xl space-y-4">
          <div className="flex items-center gap-2.5 text-slate-900 dark:text-slate-100">
            <Calendar className="w-5 h-5 text-emerald-700 dark:text-emerald-400 shrink-0" />
            <h2 className="text-lg font-semibold">
              Connect Sensory Garden Google Calendar
            </h2>
          </div>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            Link the Sensory Garden Google Account to view live calendar
            bookings, import calendar appointments straight into check-in, and
            push two-way booking updates for{' '}
            {division === 'sensory_garden'
              ? 'Sensory Garden Kenya'
              : 'Limuru E-Bikes Tigoni'}
            .
          </p>

          {currentUser && (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Account recognized: <span className="font-semibold">{currentUser.email}</span> — click below to grant an active session token for Google Calendar.
            </p>
          )}

          {authError && (
            <div className="p-3.5 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300 space-y-2">
              <p>{authError}</p>
              {isRunningInIframe() && (
                <a
                  href={getFullBrowserTabUrl()}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 font-semibold underline"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Open App in Full Browser Tab to Sign In</span>
                </a>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <GoogleSignInButton
              onClick={onGoogleSignIn}
              isLoading={isSigningIn}
              label="Sign in with Google"
            />
            {isRunningInIframe() && (
              <button
                type="button"
                onClick={onDirectGisSignIn}
                className="px-3.5 py-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                Direct Google OAuth (Iframe Mode)
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Calendar Header & Selector */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>Google Calendar Two-Way Sync</span>
            <span aria-hidden="true">·</span>
            <span>{currentUser?.email || 'Linked Google Account'}</span>
          </div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {division === 'sensory_garden'
              ? 'Sensory Garden Kenya Calendar'
              : 'Limuru E-Bikes Tigoni Calendar'}
          </h3>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={activeCalendarId}
            onChange={(e) => handleCalendarChange(e.target.value)}
            className="px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-100 max-w-xs"
          >
            <option value="primary">Primary Calendar</option>
            {calendars
              .filter((c) => !c.primary)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.summary}
                </option>
              ))}
          </select>

          <button
            type="button"
            onClick={handleTwoWayPullSync}
            disabled={isLoadingEvents}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap cursor-pointer"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${isLoadingEvents ? 'animate-spin' : ''}`}
            />
            <span>Sync Two-Way Now</span>
          </button>
        </div>
      </div>

      {calendarError && (
        <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300 flex items-center justify-between gap-3">
          <span>{calendarError}</span>
          <button
            type="button"
            onClick={onGoogleSignIn}
            className="px-3 py-1.5 bg-white dark:bg-slate-800 border border-red-200 dark:border-red-800 rounded-md font-semibold whitespace-nowrap cursor-pointer"
          >
            Re-authenticate
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Left: Live Google Calendar Events (Pull / Import) */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div>
              <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Live Google Calendar Events
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Import calendar bookings directly into registration
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {events.length} events
            </span>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[420px] overflow-y-auto">
            {isLoadingEvents ? (
              <div className="p-6 space-y-3">
                <div className="h-10 bg-slate-100 dark:bg-slate-800 rounded animate-pulse" />
                <div className="h-10 bg-slate-100 dark:bg-slate-800 rounded animate-pulse" />
              </div>
            ) : events.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                No upcoming or recent events found in the selected Google Calendar.
              </div>
            ) : (
              events.map((ev) => {
                const alreadyLinked = divisionBookings.some(
                  (b) => b.googleCalendarEventId === ev.id
                );
                return (
                  <div
                    key={ev.id}
                    className="px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/50"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {ev.summary}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                        {ev.dateStr} · {ev.startTime}–{ev.endTime}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {alreadyLinked ? (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                          <Check className="w-3.5 h-3.5" />
                          Linked
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onImportCalendarEvent(ev)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                        >
                          <ArrowDownToLine className="w-3.5 h-3.5" />
                          <span>Import</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right: App Bookings Sync Status (Push / Update / Remove) */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div>
              <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Push & Manage App Bookings
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Sync registrations to Google Calendar or push updates
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {divisionBookings.length} bookings
            </span>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[420px] overflow-y-auto">
            {divisionBookings.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                No registered bookings yet. Register a client to sync to Google Calendar.
              </div>
            ) : (
              divisionBookings.slice(0, 30).map((b) => {
                const dateVal =
                  division === 'sensory_garden'
                    ? (b as SensoryGardenBooking).visitDate
                    : (b as EbikeBooking).rideDate;
                return (
                  <div
                    key={b.id}
                    className="px-5 py-3.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {b.clientName}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                        {dateVal} · {b.startTime} · {formatKsh(b.totalAmountKsh)}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {b.googleCalendarEventId ? (
                        <>
                          <button
                            type="button"
                            disabled={isMutating}
                            onClick={() => requestUpdateCalendarEvent(b)}
                            className="px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            Push Update
                          </button>
                          <button
                            type="button"
                            disabled={isMutating}
                            onClick={() => requestDeleteCalendarEvent(b)}
                            className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                            title="Remove from Google Calendar"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          disabled={isMutating}
                          onClick={() => handlePushNewToCalendar(b)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800 rounded-lg hover:bg-emerald-50 dark:hover:bg-emerald-950/40 whitespace-nowrap cursor-pointer"
                        >
                          <Upload className="w-3.5 h-3.5" />
                          <span>Push to Calendar</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Explicit Confirmation Dialog for Mutating/Deleting Google Calendar Events */}
      {pendingConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h4 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  {pendingConfirm.type === 'delete'
                    ? 'Confirm Google Calendar Removal'
                    : 'Confirm Google Calendar Update'}
                </h4>
                <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  {pendingConfirm.eventTitle}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  {pendingConfirm.details}
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={isMutating}
                onClick={() => setPendingConfirm(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isMutating}
                onClick={async () => {
                  setIsMutating(true);
                  try {
                    await pendingConfirm.onConfirm();
                    setPendingConfirm(null);
                  } catch (err: any) {
                    onNotify(err?.message || 'Calendar action failed.');
                  } finally {
                    setIsMutating(false);
                  }
                }}
                className={`px-4 py-2 text-xs font-semibold text-white rounded-lg cursor-pointer ${
                  pendingConfirm.type === 'delete'
                    ? 'bg-red-600 hover:bg-red-700'
                    : 'bg-emerald-700 hover:bg-emerald-800'
                }`}
              >
                {isMutating
                  ? 'Applying...'
                  : pendingConfirm.type === 'delete'
                    ? 'Confirm Delete'
                    : 'Confirm Update'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
