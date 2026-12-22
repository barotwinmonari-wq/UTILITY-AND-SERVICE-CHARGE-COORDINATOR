import { GoogleCalendarEvent, GoogleCalendarInfo } from '../types';

const CALENDAR_API_BASE = 'https://www.googleapis.com/calendar/v3';
const TIME_ZONE = 'Africa/Nairobi';

function parseCalendarDateTime(dt?: { dateTime?: string; date?: string }): {
  iso: string;
  dateStr: string;
  timeStr: string;
} {
  if (!dt) {
    const today = new Date().toISOString().split('T')[0];
    return { iso: `${today}T09:00:00+03:00`, dateStr: today, timeStr: '09:00' };
  }
  if (dt.dateTime) {
    const raw = dt.dateTime;
    const datePart = raw.slice(0, 10);
    const timeMatch = raw.match(/T(\d{2}:\d{2})/);
    return {
      iso: raw,
      dateStr: datePart,
      timeStr: timeMatch ? timeMatch[1] : '09:00',
    };
  }
  const d = dt.date || new Date().toISOString().split('T')[0];
  return {
    iso: `${d}T09:00:00+03:00`,
    dateStr: d,
    timeStr: '09:00',
  };
}

export function toNairobiIso(dateStr: string, timeStr: string): string {
  const cleanTime = timeStr.length === 5 ? `${timeStr}:00` : timeStr;
  return `${dateStr}T${cleanTime}+03:00`;
}

export async function listGoogleCalendars(
  accessToken: string
): Promise<GoogleCalendarInfo[]> {
  const res = await fetch(`${CALENDAR_API_BASE}/users/me/calendarList`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (res.status === 401) {
    throw new Error('401_UNAUTHORIZED');
  }
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Google Calendar list failed (${res.status}): ${errText}`);
  }

  const data = await res.json();
  const items = Array.isArray(data.items) ? data.items : [];
  return items.map((c: any) => ({
    id: String(c.id),
    summary: String(c.summary || c.id),
    primary: Boolean(c.primary),
    accessRole: c.accessRole,
    backgroundColor: c.backgroundColor,
    timeZone: c.timeZone,
  }));
}

export async function fetchGoogleCalendarEvents(
  accessToken: string,
  calendarId = 'primary',
  options?: {
    timeMin?: string;
    timeMax?: string;
    maxResults?: number;
  }
): Promise<GoogleCalendarEvent[]> {
  const now = new Date();
  const defaultMin = new Date(now);
  defaultMin.setDate(now.getDate() - 14);
  const defaultMax = new Date(now);
  defaultMax.setDate(now.getDate() + 45);

  const params = new URLSearchParams({
    singleEvents: 'true',
    orderBy: 'startTime',
    maxResults: String(options?.maxResults ?? 100),
    timeMin: options?.timeMin || defaultMin.toISOString(),
    timeMax: options?.timeMax || defaultMax.toISOString(),
  });

  const url = `${CALENDAR_API_BASE}/calendars/${encodeURIComponent(calendarId)}/events?${params.toString()}`;
  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (res.status === 401) {
    throw new Error('401_UNAUTHORIZED');
  }
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Calendar fetch failed (${res.status}): ${errText}`);
  }

  const data = await res.json();
  const items = Array.isArray(data.items) ? data.items : [];
  return items
    .filter((ev: any) => ev.status !== 'cancelled')
    .map((ev: any) => {
      const startParsed = parseCalendarDateTime(ev.start);
      const endParsed = parseCalendarDateTime(ev.end);
      return {
        id: String(ev.id),
        calendarId,
        summary: String(ev.summary || '(Untitled Booking)'),
        description: ev.description || '',
        location: ev.location || '',
        startIso: startParsed.iso,
        endIso: endParsed.iso,
        dateStr: startParsed.dateStr,
        startTime: startParsed.timeStr,
        endTime: endParsed.timeStr,
        htmlLink: ev.htmlLink,
        status: ev.status,
        updated: ev.updated,
      };
    });
}

export interface CalendarEventUpsertInput {
  summary: string;
  description: string;
  location: string;
  dateStr: string;
  startTime: string;
  endTime: string;
  attendeeEmail?: string;
}

export async function createGoogleCalendarEvent(
  accessToken: string,
  calendarId: string,
  input: CalendarEventUpsertInput
): Promise<GoogleCalendarEvent> {
  const body: Record<string, unknown> = {
    summary: input.summary,
    description: input.description,
    location: input.location,
    start: {
      dateTime: toNairobiIso(input.dateStr, input.startTime),
      timeZone: TIME_ZONE,
    },
    end: {
      dateTime: toNairobiIso(input.dateStr, input.endTime),
      timeZone: TIME_ZONE,
    },
  };

  if (input.attendeeEmail && input.attendeeEmail.includes('@')) {
    body.attendees = [{ email: input.attendeeEmail.trim() }];
  }

  const res = await fetch(
    `${CALENDAR_API_BASE}/calendars/${encodeURIComponent(calendarId)}/events`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    }
  );

  if (res.status === 401) {
    throw new Error('401_UNAUTHORIZED');
  }
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Failed to create Calendar event (${res.status}): ${errText}`);
  }

  const ev = await res.json();
  const startParsed = parseCalendarDateTime(ev.start);
  const endParsed = parseCalendarDateTime(ev.end);
  return {
    id: String(ev.id),
    calendarId,
    summary: String(ev.summary || input.summary),
    description: ev.description || '',
    location: ev.location || '',
    startIso: startParsed.iso,
    endIso: endParsed.iso,
    dateStr: startParsed.dateStr,
    startTime: startParsed.timeStr,
    endTime: endParsed.timeStr,
    htmlLink: ev.htmlLink,
    status: ev.status,
    updated: ev.updated,
  };
}

export async function updateGoogleCalendarEvent(
  accessToken: string,
  calendarId: string,
  eventId: string,
  input: CalendarEventUpsertInput
): Promise<GoogleCalendarEvent> {
  const body: Record<string, unknown> = {
    summary: input.summary,
    description: input.description,
    location: input.location,
    start: {
      dateTime: toNairobiIso(input.dateStr, input.startTime),
      timeZone: TIME_ZONE,
    },
    end: {
      dateTime: toNairobiIso(input.dateStr, input.endTime),
      timeZone: TIME_ZONE,
    },
  };

  if (input.attendeeEmail && input.attendeeEmail.includes('@')) {
    body.attendees = [{ email: input.attendeeEmail.trim() }];
  }

  const res = await fetch(
    `${CALENDAR_API_BASE}/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    }
  );

  if (res.status === 401) {
    throw new Error('401_UNAUTHORIZED');
  }
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Failed to update Calendar event (${res.status}): ${errText}`);
  }

  const ev = await res.json();
  const startParsed = parseCalendarDateTime(ev.start);
  const endParsed = parseCalendarDateTime(ev.end);
  return {
    id: String(ev.id),
    calendarId,
    summary: String(ev.summary || input.summary),
    description: ev.description || '',
    location: ev.location || '',
    startIso: startParsed.iso,
    endIso: endParsed.iso,
    dateStr: startParsed.dateStr,
    startTime: startParsed.timeStr,
    endTime: endParsed.timeStr,
    htmlLink: ev.htmlLink,
    status: ev.status,
    updated: ev.updated,
  };
}

export async function deleteGoogleCalendarEvent(
  accessToken: string,
  calendarId: string,
  eventId: string
): Promise<void> {
  const res = await fetch(
    `${CALENDAR_API_BASE}/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`,
    {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  if (res.status === 401) {
    throw new Error('401_UNAUTHORIZED');
  }
  if (!res.ok && res.status !== 404 && res.status !== 410) {
    const errText = await res.text();
    throw new Error(`Failed to delete Calendar event (${res.status}): ${errText}`);
  }
}
