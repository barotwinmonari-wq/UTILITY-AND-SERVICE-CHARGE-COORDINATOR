import React, { useMemo } from 'react';
import { ChevronLeft, ChevronRight, Calendar as CalendarIcon, X } from 'lucide-react';

interface DayBookingStats {
  count: number;
  guests: number;
}

interface BookingsCalendarPickerProps {
  /** YYYY-MM-DD of currently selected day, or null for all dates */
  selectedDate: string | null;
  onSelectDate: (dateStr: string | null) => void;
  /** Displayed month anchor (year, 0-based month) */
  viewYear: number;
  viewMonth: number;
  onChangeMonth: (year: number, month: number) => void;
  /** Map of YYYY-MM-DD -> non-cancelled booking stats */
  statsByDate: Record<string, DayBookingStats>;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function toYmd(year: number, month: number, day: number): string {
  return `${year}-${pad2(month + 1)}-${pad2(day)}`;
}

export function formatDisplayDate(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y || 2026, (m || 1) - 1, d || 1));
  return dt.toLocaleDateString('en-KE', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export const BookingsCalendarPicker: React.FC<BookingsCalendarPickerProps> = ({
  selectedDate,
  onSelectDate,
  viewYear,
  viewMonth,
  onChangeMonth,
  statsByDate,
}) => {
  const todayStr = useMemo(() => {
    const now = new Date();
    return toYmd(now.getFullYear(), now.getMonth(), now.getDate());
  }, []);

  const monthLabel = useMemo(() => {
    const dt = new Date(Date.UTC(viewYear, viewMonth, 1));
    return dt.toLocaleDateString('en-KE', {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    });
  }, [viewYear, viewMonth]);

  const calendarCells = useMemo(() => {
    const firstDayDow = new Date(Date.UTC(viewYear, viewMonth, 1)).getUTCDay(); // 0 = Sun
    const daysInMonth = new Date(Date.UTC(viewYear, viewMonth + 1, 0)).getUTCDate();
    const cells: Array<{ key: string; dateStr: string | null; day: number | null }> = [];

    for (let i = 0; i < firstDayDow; i++) {
      cells.push({ key: `pad-start-${i}`, dateStr: null, day: null });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = toYmd(viewYear, viewMonth, d);
      cells.push({ key: dateStr, dateStr, day: d });
    }
    while (cells.length % 7 !== 0) {
      cells.push({ key: `pad-end-${cells.length}`, dateStr: null, day: null });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const monthTotalBookings = useMemo(() => {
    const prefix = `${viewYear}-${pad2(viewMonth + 1)}-`;
    let count = 0;
    let guests = 0;
    Object.entries(statsByDate).forEach(([dateStr, st]) => {
      if (dateStr.startsWith(prefix)) {
        count += st.count;
        guests += st.guests;
      }
    });
    return { count, guests };
  }, [statsByDate, viewYear, viewMonth]);

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      onChangeMonth(viewYear - 1, 11);
    } else {
      onChangeMonth(viewYear, viewMonth - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      onChangeMonth(viewYear + 1, 0);
    } else {
      onChangeMonth(viewYear, viewMonth + 1);
    }
  };

  const handleJumpToday = () => {
    const now = new Date();
    onChangeMonth(now.getFullYear(), now.getMonth());
    onSelectDate(toYmd(now.getFullYear(), now.getMonth(), now.getDate()));
  };

  return (
    <div className="px-4 py-3.5 bg-slate-50/70 dark:bg-slate-800/35 border-b border-slate-200 dark:border-slate-800 space-y-3">
      {/* Calendar Header Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handlePrevMonth}
            aria-label="Previous month"
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <span className="min-w-[132px] text-center text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100">
            {monthLabel}
          </span>
          <button
            type="button"
            onClick={handleNextMonth}
            aria-label="Next month"
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
          <span className="hidden sm:inline-block ml-2 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {monthTotalBookings.count} booking{monthTotalBookings.count === 1 ? '' : 's'} ·{' '}
            {monthTotalBookings.guests} guest{monthTotalBookings.guests === 1 ? '' : 's'}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleJumpToday}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <CalendarIcon className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
            <span>Today</span>
          </button>
          {selectedDate && (
            <button
              type="button"
              onClick={() => onSelectDate(null)}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 transition-colors cursor-pointer"
            >
              <X className="w-3 h-3" />
              <span>All Dates</span>
            </button>
          )}
        </div>
      </div>

      {/* Sun–Sat Weekday Row + Day Grid */}
      <div className="grid grid-cols-7 gap-1 text-center">
        {WEEKDAYS.map((wd) => (
          <div
            key={wd}
            className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 py-1"
          >
            {wd}
          </div>
        ))}

        {calendarCells.map((cell) => {
          if (!cell.dateStr || cell.day === null) {
            return <div key={cell.key} className="h-10 sm:h-11" />;
          }

          const isSelected = selectedDate === cell.dateStr;
          const isToday = cell.dateStr === todayStr;
          const dayStats = statsByDate[cell.dateStr];
          const hasBookings = !!dayStats && dayStats.count > 0;

          return (
            <button
              key={cell.key}
              type="button"
              onClick={() =>
                onSelectDate(isSelected ? null : cell.dateStr)
              }
              title={
                hasBookings
                  ? `${formatDisplayDate(cell.dateStr)}: ${dayStats.count} booking(s), ${dayStats.guests} guest(s)`
                  : `View bookings for ${formatDisplayDate(cell.dateStr)}`
              }
              className={`h-10 sm:h-11 rounded-lg flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer border ${
                isSelected
                  ? 'bg-emerald-700 border-emerald-700 text-white font-semibold'
                  : isToday
                    ? 'bg-white dark:bg-slate-900 border-emerald-500/70 text-emerald-800 dark:text-emerald-300 font-semibold hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                    : hasBookings
                      ? 'bg-white dark:bg-slate-900 border-emerald-200 dark:border-emerald-900/70 text-slate-900 dark:text-slate-100 hover:bg-emerald-50/70 dark:hover:bg-emerald-950/30'
                      : 'bg-transparent border-transparent text-slate-600 dark:text-slate-400 hover:bg-white dark:hover:bg-slate-900 hover:border-slate-200 dark:hover:border-slate-700'
              }`}
            >
              <span className="text-xs leading-none font-mono tabular-nums">
                {cell.day}
              </span>
              {hasBookings ? (
                <span
                  className={`text-[9px] leading-none font-mono tabular-nums px-1 rounded ${
                    isSelected
                      ? 'bg-white/20 text-white'
                      : 'bg-emerald-100 dark:bg-emerald-900/70 text-emerald-800 dark:text-emerald-300 font-semibold'
                  }`}
                >
                  {dayStats.count}
                </span>
              ) : (
                <span className="h-[11px]" />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
};
