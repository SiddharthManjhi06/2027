import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { Icon, type IconName } from '../icons';
import { usePlanner } from '../store';
import {
  ENTRY_KINDS,
  ENTRY_KIND_META,
  type CalendarEntry,
  type EntryKind,
  type Goal,
  type PageKey,
  type Routine,
} from '../types';
import { entryOf, habitIcon, isScheduledOn, meetsMinimum, scheduledToday } from '../habitLogic';
import { routineProgress, runOf, routinesOn } from '../routineLogic';
import { goalDeadlineKey, goalPercent } from '../goalLogic';
import {
  dayKey,
  fmtMoney,
  monthMatrix,
  MONTHS,
  pad2,
  parseDayKey,
  uid,
  weekDays,
  weekdayLabels,
  type CalCell,
} from '../utils';

const KIND_ICON: Record<EntryKind, IconName> = {
  event: 'calendar',
  bill: 'receipt',
  birthday: 'gift',
};

const KIND_ORDER: Record<EntryKind, number> = { event: 0, bill: 1, birthday: 2 };

function monthShort(date: Date): string {
  return MONTHS[date.getMonth()].slice(0, 3);
}

function sortEntries(list: CalendarEntry[]): CalendarEntry[] {
  return [...list].sort((a, b) => {
    if (a.time && b.time) return a.time.localeCompare(b.time);
    if (a.time) return -1;
    if (b.time) return 1;
    return KIND_ORDER[a.kind] - KIND_ORDER[b.kind];
  });
}

function countsText(entries: CalendarEntry[]): string {
  const parts: string[] = [];
  for (const kind of ENTRY_KINDS) {
    const n = entries.filter((e) => e.kind === kind).length;
    if (n > 0) {
      const meta = ENTRY_KIND_META[kind];
      parts.push(`${n} ${n === 1 ? meta.label.toLowerCase() : meta.plural}`);
    }
  }
  return parts.length > 0 ? parts.join(' · ') : 'Nothing planned yet';
}

function rangeLabel(days: CalCell[]): string {
  const a = days[0].date;
  const b = days[days.length - 1].date;
  if (a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth()) {
    return `${a.getDate()}–${b.getDate()} ${MONTHS[a.getMonth()]} ${a.getFullYear()}`;
  }
  if (a.getFullYear() === b.getFullYear()) {
    return `${a.getDate()} ${monthShort(a)} – ${b.getDate()} ${monthShort(b)} ${b.getFullYear()}`;
  }
  return `${a.getDate()} ${monthShort(a)} ${a.getFullYear()} – ${b.getDate()} ${monthShort(b)} ${b.getFullYear()}`;
}

function entryMetaText(entry: CalendarEntry): string {
  if (entry.kind === 'event') return entry.time ? `Event · ${entry.time}` : 'Event · all day';
  if (entry.kind === 'bill') {
    const amount = entry.amount != null ? fmtMoney(entry.amount) : 'No amount';
    return `Bill · ${amount} · ${entry.paid ? 'paid' : 'due'}`;
  }
  return 'Birthday';
}

interface NewEntryData {
  title: string;
  kind: EntryKind;
  time: string;
  amount: string;
}

export function CalendarPage({ onNavigate }: { onNavigate?: (page: PageKey) => void }) {
  const { state, update } = usePlanner();
  const entries = state.entries;
  const weekStart: 0 | 1 = state.settings.weekStart === 0 ? 0 : 1;
  const layers = state.settings.calendarShow;
  const setLayers = (patch: Partial<typeof layers>) =>
    update((s) => ({ ...s, settings: { ...s.settings, calendarShow: { ...s.settings.calendarShow, ...patch } } }));

  const today = useMemo(() => {
    const n = new Date();
    return new Date(n.getFullYear(), n.getMonth(), n.getDate());
  }, []);
  const todayKey = dayKey(today);
  const homeKey = todayKey;

  const [view, setView] = useState<'month' | 'week'>('month');
  const [cursorKey, setCursorKey] = useState(homeKey);
  const [selectedKey, setSelectedKey] = useState(homeKey);
  const [editing, setEditing] = useState<CalendarEntry | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [overKey, setOverKey] = useState<string | null>(null);
  const [status, setStatus] = useState('');
  const statusTimer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (statusTimer.current) window.clearTimeout(statusTimer.current);
    },
    [],
  );

  const announce = (message: string) => {
    setStatus(message);
    if (statusTimer.current) window.clearTimeout(statusTimer.current);
    statusTimer.current = window.setTimeout(() => setStatus(''), 3200);
  };

  const cursor = useMemo(() => parseDayKey(cursorKey), [cursorKey]);
  const selected = useMemo(() => parseDayKey(selectedKey), [selectedKey]);

  const monthCells = useMemo(() => monthMatrix(cursor.getFullYear(), cursor.getMonth(), weekStart), [cursor, weekStart]);
  const weekCells = useMemo(() => weekDays(cursor, weekStart), [cursor, weekStart]);
  const dayLabels = useMemo(() => (weekStart === 0 ? ['Sun', ...weekdayLabels(1).slice(0, 6)] : weekdayLabels(1)), [weekStart]);

  const habitsFor = (key: string) => (layers.habits ? scheduledToday(state.habits, key) : []);
  const routinesFor = (key: string) =>
    layers.routines ? routinesOn(state.routines, key).filter((r) => !r.createdAt || r.createdAt <= key) : [];
  const goalsFor = (key: string) => (layers.goals ? state.goals.filter((g) => !g.archived && goalDeadlineKey(g) === key) : []);

  const byDay = useMemo(() => {
    const map: Record<string, CalendarEntry[]> = {};
    for (const entry of entries) {
      if (!map[entry.date]) map[entry.date] = [];
      map[entry.date].push(entry);
    }
    for (const key of Object.keys(map)) map[key] = sortEntries(map[key]);
    return map;
  }, [entries]);

  const monthKey = `${cursor.getFullYear()}-${pad2(cursor.getMonth() + 1)}`;
  const monthEntries = useMemo(() => entries.filter((e) => e.date.startsWith(monthKey)), [entries, monthKey]);
  const weekEntries = useMemo(
    () => weekCells.flatMap((c) => byDay[c.key] ?? []),
    [weekCells, byDay],
  );

  const heading = view === 'month' ? `${MONTHS[cursor.getMonth()]} ${cursor.getFullYear()}` : rangeLabel(weekCells);
  const visibleCountText = countsText(view === 'month' ? monthEntries : weekEntries);
  const selectedEntries = byDay[selectedKey] ?? [];

  /* ----------------------------- actions ----------------------------- */

  const selectDay = (key: string, moveCursor = false) => {
    setSelectedKey(key);
    if (moveCursor) setCursorKey(key);
  };

  const shift = (dir: -1 | 1) => {
    const next =
      view === 'month'
        ? new Date(cursor.getFullYear(), cursor.getMonth() + dir, 1)
        : new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() + 7 * dir);
    const key = dayKey(next);
    setCursorKey(key);
    setSelectedKey(key);
  };

  const goHome = () => {
    setCursorKey(homeKey);
    setSelectedKey(homeKey);
  };

  const jumpYear = (nextYear: number) => {
    const month = cursor.getMonth();
    const key = dayKey(new Date(nextYear, month, 1));
    setCursorKey(key);
    setSelectedKey(key);
  };

  // Arrow keys move one month (or week) when focus is not inside a form field.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      const el = e.target as HTMLElement | null;
      const tag = el?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'select' || tag === 'textarea' || el?.isContentEditable) return;
      e.preventDefault();
      const dir = e.key === 'ArrowLeft' ? -1 : 1;
      const next =
        view === 'month'
          ? new Date(cursor.getFullYear(), cursor.getMonth() + dir, 1)
          : new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() + 7 * dir);
      const key = dayKey(next);
      setCursorKey(key);
      setSelectedKey(key);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [view, cursor]);

  const moveEntry = (id: string, key: string) => {
    const entry = entries.find((e) => e.id === id);
    if (!entry || entry.date === key) return;
    update((s) => ({
      ...s,
      entries: s.entries.map((e) => (e.id === id ? { ...e, date: key } : e)),
    }));
    setSelectedKey(key);
    setCursorKey(key);
    const d = parseDayKey(key);
    announce(`Moved “${entry.title}” to ${d.getDate()} ${monthShort(d)}.`);
  };

  // Pointer-based dragging: works with a mouse and with touch, and a short
  // press without movement still opens the editor.
  const dragRef = useRef<{ id: string; x: number; y: number; active: boolean; overKey: string | null } | null>(null);
  const suppressClick = useRef(false);

  const onChipPointerDown = (e: ReactPointerEvent<HTMLButtonElement>, entry: CalendarEntry) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    dragRef.current = { id: entry.id, x: e.clientX, y: e.clientY, active: false, overKey: null };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onChipPointerMove = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const d = dragRef.current;
    if (!d) return;
    if (!d.active) {
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 7) return;
      d.active = true;
      setDragId(d.id);
    }
    e.preventDefault();
    const under = document.elementFromPoint(e.clientX, e.clientY);
    const key = under?.closest('[data-day-key]')?.getAttribute('data-day-key') ?? null;
    if (d.overKey !== key) {
      d.overKey = key;
      setOverKey(key);
    }
  };

  const onChipPointerUp = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const d = dragRef.current;
    if (!d) return;
    dragRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setDragId(null);
    setOverKey(null);
    if (!d.active) return;
    suppressClick.current = true;
    window.setTimeout(() => {
      suppressClick.current = false;
    }, 80);
    if (d.overKey) moveEntry(d.id, d.overKey);
  };

  const onChipPointerCancel = () => {
    dragRef.current = null;
    setDragId(null);
    setOverKey(null);
  };

  const openEntry = (entry: CalendarEntry) => {
    if (suppressClick.current) {
      suppressClick.current = false;
      return;
    }
    setEditing(entry);
  };

  const addEntry = (data: NewEntryData) => {
    if (!data.title.trim()) return;
    const entry: CalendarEntry = { id: uid('e'), title: data.title.trim(), kind: data.kind, date: selectedKey };
    if (data.kind === 'event' && data.time) entry.time = data.time;
    if (data.kind === 'bill') {
      if (data.amount !== '' && !Number.isNaN(Number(data.amount))) {
        entry.amount = Math.max(0, Number(data.amount));
      }
      entry.paid = false;
    }
    update((s) => ({ ...s, entries: [...s.entries, entry] }));
    announce(`${ENTRY_KIND_META[data.kind].label} added to ${selected.getDate()} ${monthShort(selected)}.`);
  };

  const saveEntry = (next: CalendarEntry) => {
    update((s) => ({
      ...s,
      entries: s.entries.map((e) => (e.id === next.id ? next : e)),
    }));
    setEditing(null);
    setSelectedKey(next.date);
    setCursorKey(next.date);
    const d = parseDayKey(next.date);
    announce(`Saved “${next.title}” for ${d.getDate()} ${monthShort(d)}.`);
  };

  const deleteEntry = (id: string) => {
    update((s) => ({ ...s, entries: s.entries.filter((e) => e.id !== id) }));
    setEditing(null);
    announce('Entry removed.');
  };

  const togglePaid = (id: string) => {
    update((s) => ({
      ...s,
      entries: s.entries.map((e) => (e.id === id ? { ...e, paid: !e.paid } : e)),
    }));
  };

  /* ----------------------------- layout ----------------------------- */

  return (
    <div className="page calendar-page">
      <header className="page-head">
        <div>
          <p className="page-eyebrow">
            <span className="eyebrow-rule" aria-hidden="true" /> Calendar · {cursor.getFullYear()}
          </p>
          <h1>
            The year, gently <em>paced.</em>
          </h1>
          <p className="page-sub">
            Events, bills and birthdays in one calm view. Drag an entry to another day to reschedule
            it, or tap it to edit. Everything saves on this device.
          </p>
        </div>
        <div className="page-head-actions">
          <span className="status-pill">
            <Icon name="calendar" size={14} />
            {entries.filter((e) => e.date.startsWith(`${cursor.getFullYear()}-`)).length} entries in {cursor.getFullYear()}
          </span>
        </div>
      </header>

      <div className="cal-bar">
        <div className="cal-bar-left">
          <div className="cal-nav">
            <button
              type="button"
              className="cal-arrow flip"
              onClick={() => shift(-1)}
              aria-label={view === 'month' ? 'Previous month' : 'Previous week'}
              title={view === 'month' ? 'Previous month' : 'Previous week'}
            >
              <Icon name="chevron" size={16} />
            </button>
            <button type="button" className="btn btn-ghost cal-home" onClick={goHome}>
              Today
            </button>
            <button
              type="button"
              className="cal-arrow"
              onClick={() => shift(1)}
              aria-label={view === 'month' ? 'Next month' : 'Next week'}
              title={view === 'month' ? 'Next month' : 'Next week'}
            >
              <Icon name="chevron" size={16} />
            </button>
          </div>
          <div className="cal-heading">
            <h2 className="section-title">{heading}</h2>
            <p>{visibleCountText}</p>
          </div>
        </div>
        <div className="cal-bar-right">
          <select
            className="select cal-year"
            value={cursor.getFullYear()}
            onChange={(e) => jumpYear(Number(e.target.value))}
            aria-label="Calendar year"
            title="Jump to a year"
          >
            {Array.from({ length: 7 }, (_, i) => 2025 + i).map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
          <div className="seg" role="tablist" aria-label="Calendar view">
            <button
              type="button"
              role="tab"
              aria-selected={view === 'month'}
              className={view === 'month' ? 'on' : ''}
              onClick={() => setView('month')}
            >
              <Icon name="calendar" size={14} /> Month
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={view === 'week'}
              className={view === 'week' ? 'on' : ''}
              onClick={() => setView('week')}
            >
              <Icon name="clock" size={14} /> Week
            </button>
          </div>
        </div>
      </div>

      <div className="cal-layers" role="group" aria-label="Show on calendar">
        <span className="mini-label">Show on calendar</span>
        {(
          [
            ['habits', 'Habits'],
            ['routines', 'Routines'],
            ['goals', 'Goal deadlines'],
          ] as [keyof typeof layers, string][]
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            className={`pill ${layers[key] ? 'on' : ''}`}
            aria-pressed={layers[key]}
            onClick={() => setLayers({ [key]: !layers[key] })}
          >
            {label}
          </button>
        ))}
        <span className="cal-layer-hint"><Icon name="arrow" size={11} /> Left and right arrow keys move month or week</span>
      </div>

      {status && (
        <p className="inline-hint cal-hint" role="status">
          {status}
        </p>
      )}

      <div className="cal-layout">
        <div className="cal-main">
          {view === 'month' ? (
            <section className="card month-card">
              <header className="card-head compact cal-card-head">
                <div>
                  <p className="eyebrow">Month view</p>
                  <h2 className="card-title small">{MONTHS[cursor.getMonth()]} at a glance</h2>
                </div>
                <span className="soft-pill">
                  <span className="grip" aria-hidden="true">⋮⋮</span> Drag an entry to another day
                </span>
              </header>

              <div className="month-weekdays" aria-hidden="true">
                {dayLabels.map((d, i) => (
                  <span key={`${d}-${i}`}>{d}</span>
                ))}
              </div>

              <div className="month-grid">
                {monthCells.map((cell) => {
                  const list = byDay[cell.key] ?? [];
                  const shown = list.slice(0, 3);
                  const extra = list.length - shown.length;
                  const classes = [
                    'day-cell',
                    cell.inMonth ? '' : 'out',
                    cell.isToday ? 'today' : '',
                    cell.key === selectedKey ? 'selected' : '',
                    overKey === cell.key ? 'over' : '',
                  ]
                    .filter(Boolean)
                    .join(' ');
                  return (
                    <div
                      key={cell.key}
                      className={classes}
                      data-day-key={cell.key}
                      onClick={() => selectDay(cell.key, !cell.inMonth)}
                    >
                      <span className="day-num">
                        <b>{cell.date.getDate()}</b>
                        {cell.isToday && <i>Today</i>}
                      </span>
                      <div className="day-chips">
                        {shown.map((entry) => (
                          <EntryChip
                            key={entry.id}
                            entry={entry}
                            dragging={dragId === entry.id}
                            onOpen={() => openEntry(entry)}
                            onPointerDown={onChipPointerDown}
                            onPointerMove={onChipPointerMove}
                            onPointerUp={onChipPointerUp}
                            onPointerCancel={onChipPointerCancel}
                          />
                        ))}
                        {extra > 0 && (
                          <button
                            type="button"
                            className="cal-more"
                            onClick={(ev) => {
                              ev.stopPropagation();
                              selectDay(cell.key, !cell.inMonth);
                            }}
                            aria-label={`${extra} more on ${cell.date.getDate()} ${monthShort(cell.date)}. Select this day.`}
                          >
                            +{extra} more
                          </button>
                        )}
                      </div>
                      <DayMeta habits={habitsFor(cell.key)} routines={routinesFor(cell.key)} goalsCount={goalsFor(cell.key).length} />
                    </div>
                  );
                })}
              </div>

              <div className="cal-legend" aria-label="Colour key">
                {ENTRY_KINDS.map((kind) => (
                  <span key={kind}>
                    <i style={{ background: ENTRY_KIND_META[kind].color }} aria-hidden="true" />
                    {ENTRY_KIND_META[kind].plural}
                  </span>
                ))}
              </div>
            </section>
          ) : (
            <section className="card week-card">
              <header className="card-head compact cal-card-head">
                <div>
                  <p className="eyebrow">Week view</p>
                  <h2 className="card-title small">{rangeLabel(weekCells)}</h2>
                </div>
                <span className="soft-pill">
                  <span className="grip" aria-hidden="true">⋮⋮</span> Drag an entry to another day
                </span>
              </header>

              <div className="week-scroll">
                <div className="week-grid">
                  {weekCells.map((cell, index) => {
                    const list = byDay[cell.key] ?? [];
                    const classes = [
                      'week-col',
                      cell.isToday ? 'today' : '',
                      cell.key === selectedKey ? 'selected' : '',
                      overKey === cell.key ? 'over' : '',
                    ]
                      .filter(Boolean)
                      .join(' ');
                    return (
                      <div
                        key={cell.key}
                        className={classes}
                        data-day-key={cell.key}
                        onClick={() => selectDay(cell.key)}
                      >
                        <div className="week-col-head">
                          <span>{cell.date.toLocaleDateString('en-GB', { weekday: 'short' })}</span>
                          <b className={cell.isToday ? 'on' : ''}>{cell.date.getDate()}</b>
                        </div>
                        <div className="week-col-body">
                          {list.length === 0 ? (
                            <p className="week-empty">Open</p>
                          ) : (
                            list.map((entry) => (
                              <EntryChip
                                key={entry.id}
                                entry={entry}
                                detailed
                                dragging={dragId === entry.id}
                                onOpen={() => openEntry(entry)}
                                onPointerDown={onChipPointerDown}
                                onPointerMove={onChipPointerMove}
                                onPointerUp={onChipPointerUp}
                                onPointerCancel={onChipPointerCancel}
                              />
                            ))
                          )}
                        </div>
                        <DayMeta habits={habitsFor(cell.key)} routines={routinesFor(cell.key)} goalsCount={goalsFor(cell.key).length} />
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="cal-legend" aria-label="Colour key">
                {ENTRY_KINDS.map((kind) => (
                  <span key={kind}>
                    <i style={{ background: ENTRY_KIND_META[kind].color }} aria-hidden="true" />
                    {ENTRY_KIND_META[kind].plural}
                  </span>
                ))}
              </div>
            </section>
          )}
        </div>

        <DayPanel
          date={selected}
          dateKey={selectedKey}
          entries={selectedEntries}
          onAdd={addEntry}
          onOpen={(entry) => setEditing(entry)}
          onTogglePaid={togglePaid}
          habits={habitsFor(selectedKey)}
          routines={routinesFor(selectedKey)}
          goals={goalsFor(selectedKey)}
          habitLog={state.habitLog}
          routineLog={state.routineLog}
          allHabits={state.habits}
          onNavigate={onNavigate}
        />
      </div>

      {editing && (
        <EntryModal
          entry={editing}
          onClose={() => setEditing(null)}
          onSave={saveEntry}
          onDelete={deleteEntry}
        />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Entry chip                                                          */
/* ------------------------------------------------------------------ */

interface EntryChipProps {
  entry: CalendarEntry;
  detailed?: boolean;
  dragging: boolean;
  onOpen: () => void;
  onPointerDown: (e: ReactPointerEvent<HTMLButtonElement>, entry: CalendarEntry) => void;
  onPointerMove: (e: ReactPointerEvent<HTMLButtonElement>) => void;
  onPointerUp: (e: ReactPointerEvent<HTMLButtonElement>) => void;
  onPointerCancel: () => void;
}

function EntryChip({
  entry,
  detailed = false,
  dragging,
  onOpen,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerCancel,
}: EntryChipProps) {
  const meta = ENTRY_KIND_META[entry.kind];
  const timeLabel = detailed ? entryMetaText(entry) : meta.label;
  return (
    <button
      type="button"
      className={`cal-chip ${detailed ? 'detailed' : ''} ${entry.paid ? 'paid' : ''} ${dragging ? 'dragging' : ''}`}
      style={{ '--kind': meta.color } as CSSProperties}
      onPointerDown={(e) => onPointerDown(e, entry)}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onClick={(e) => {
        e.stopPropagation();
        onOpen();
      }}
      title={`${entry.title} · ${entryMetaText(entry)}`}
      aria-label={`${entry.title}, ${entryMetaText(entry)}. Open to edit, or drag to another day.`}
    >
      <span className="chip-dot" aria-hidden="true" />
      <span className="chip-text">{entry.title}</span>
      {detailed && <span className="chip-meta">{timeLabel}</span>}
    </button>
  );
}

/* ------------------------------------------------------------------ */
/* Selected day panel                                                  */
/* ------------------------------------------------------------------ */

interface DayPanelProps {
  date: Date;
  dateKey: string;
  entries: CalendarEntry[];
  onAdd: (data: NewEntryData) => void;
  onOpen: (entry: CalendarEntry) => void;
  onTogglePaid: (id: string) => void;
  habits: ReturnType<typeof scheduledToday>;
  routines: Routine[];
  goals: Goal[];
  habitLog: Parameters<typeof entryOf>[0];
  routineLog: Parameters<typeof runOf>[0];
  allHabits: ReturnType<typeof scheduledToday>;
  onNavigate?: (page: PageKey) => void;
}

function DayMeta({ habits, routines, goalsCount }: { habits: { id: string }[]; routines: { id: string }[]; goalsCount: number }) {
  if (habits.length === 0 && routines.length === 0 && goalsCount === 0) return null;
  return (
    <div className="day-meta" aria-hidden="true">
      {habits.length > 0 && <span title={`${habits.length} ${habits.length === 1 ? 'habit' : 'habits'} due`}><Icon name="habits" size={10} /> {habits.length}</span>}
      {routines.length > 0 && <span title={`${routines.length} ${routines.length === 1 ? 'routine' : 'routines'}`}><Icon name="routine" size={10} /> {routines.length}</span>}
      {goalsCount > 0 && <span title={`${goalsCount} goal ${goalsCount === 1 ? 'deadline' : 'deadlines'}`}><Icon name="goals" size={10} /> {goalsCount}</span>}
    </div>
  );
}

function DayPanel({ date, dateKey, entries, onAdd, onOpen, onTogglePaid, habits, routines, goals, habitLog, routineLog, allHabits, onNavigate }: DayPanelProps) {
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<EntryKind>('event');
  const [time, setTime] = useState('');
  const [amount, setAmount] = useState('');

  useEffect(() => {
    setTitle('');
    setTime('');
    setAmount('');
  }, [dateKey]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    onAdd({ title, kind, time, amount });
    setTitle('');
    setTime('');
    setAmount('');
  };

  const weekday = date.toLocaleDateString('en-GB', { weekday: 'long' });
  const count = entries.length;

  return (
    <aside className="card cal-side" aria-label="Selected day">
      <header className="cal-side-head">
        <div>
          <p className="eyebrow">Selected day</p>
          <h2 className="card-title small">{weekday}</h2>
          <p className="card-sub">
            {count === 0 ? 'A quiet day. Nothing planned yet.' : `${count} ${count === 1 ? 'entry' : 'entries'} on this day`}
          </p>
        </div>
        <span className="cal-date" aria-hidden="true">
          <b>{date.getDate()}</b>
          <em>{monthShort(date)}</em>
        </span>
      </header>

      <div className="cal-day-list">
        {count === 0 ? (
          <p className="empty-note">A quiet day is a good day. Add something below if you like.</p>
        ) : (
          entries.map((entry) => {
            const meta = ENTRY_KIND_META[entry.kind];
            return (
              <div
                key={entry.id}
                className={`cal-row ${entry.paid ? 'paid' : ''}`}
                style={{ '--kind': meta.color } as CSSProperties}
              >
                <button
                  type="button"
                  className="cal-row-main"
                  onClick={() => onOpen(entry)}
                  aria-label={`Edit “${entry.title}”`}
                >
                  <span className="cal-row-icon" aria-hidden="true">
                    <Icon name={KIND_ICON[entry.kind]} size={15} />
                  </span>
                  <span className="cal-row-text">
                    <span className="cal-row-title">{entry.title}</span>
                    <span className="cal-row-meta">{entryMetaText(entry)}</span>
                  </span>
                </button>
                {entry.kind === 'bill' && (
                  <button
                    type="button"
                    className={`cal-paid ${entry.paid ? 'on' : ''}`}
                    onClick={() => onTogglePaid(entry.id)}
                    aria-pressed={!!entry.paid}
                    aria-label={entry.paid ? `Mark “${entry.title}” as not paid` : `Mark “${entry.title}” as paid`}
                    title={entry.paid ? 'Mark as due' : 'Mark as paid'}
                  >
                    <Icon name="check" size={12} />
                  </button>
                )}
              </div>
            );
          })
        )}
      </div>

      {(habits.length > 0 || routines.length > 0 || goals.length > 0) && (
        <div className="cal-also">
          <p className="mini-label">Also on this day</p>
          {habits.length > 0 && (
            <div className="cal-also-group">
              <span className="cal-also-title">
                <Icon name="habits" size={12} /> Habits due ({habits.length})
              </span>
              <ul>
                {habits.map((h) => {
                  const done = meetsMinimum(h, entryOf(habitLog, h.id, dateKey));
                  return (
                    <li key={h.id} className={done ? 'on' : ''}>
                      <Icon name={habitIcon(h)} size={12} /> {h.name}
                      {h.time ? <em> · {h.time}</em> : null}
                      <span>{done ? 'done' : 'open'}</span>
                    </li>
                  );
                })}
              </ul>
              {onNavigate && (
                <button type="button" className="link-btn" onClick={() => onNavigate('habits')}>
                  Open Habits
                </button>
              )}
            </div>
          )}
          {routines.length > 0 && (
            <div className="cal-also-group">
              <span className="cal-also-title">
                <Icon name="routine" size={12} /> Routines ({routines.length})
              </span>
              <ul>
                {routines.map((r) => {
                  const p = routineProgress(r, runOf(routineLog, dateKey, r.id));
                  return (
                    <li key={r.id} className={p.complete ? 'on' : ''}>
                      {r.name}
                      {r.time ? <em> · {r.time}</em> : null}
                      <span>{p.complete ? 'done' : `${p.done} of ${p.total}`}</span>
                    </li>
                  );
                })}
              </ul>
              {onNavigate && (
                <button type="button" className="link-btn" onClick={() => onNavigate('routines')}>
                  Open Routines
                </button>
              )}
            </div>
          )}
          {goals.length > 0 && (
            <div className="cal-also-group">
              <span className="cal-also-title">
                <Icon name="goals" size={12} /> Goal deadlines ({goals.length})
              </span>
              <ul>
                {goals.map((g) => (
                  <li key={g.id}>
                    {g.title}
                    <span>{goalPercent(g, allHabits, habitLog, dateKey)}%</span>
                  </li>
                ))}
              </ul>
              {onNavigate && (
                <button type="button" className="link-btn" onClick={() => onNavigate('goals')}>
                  Open Goals
                </button>
              )}
            </div>
          )}
        </div>
      )}

      <form className="cal-add" onSubmit={submit}>
        <label className="mini-label" htmlFor="cal-add-title">
          Add to this day
        </label>
        <input
          id="cal-add-title"
          className="input"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={kind === 'bill' ? 'e.g. Water bill' : kind === 'birthday' ? 'e.g. Priya’s birthday' : 'e.g. Dinner with Meera'}
          maxLength={70}
        />
        <div className="cal-add-row">
          <select
            className="select"
            value={kind}
            onChange={(e) => setKind(e.target.value as EntryKind)}
            aria-label="Entry kind"
          >
            {ENTRY_KINDS.map((k) => (
              <option key={k} value={k}>
                {ENTRY_KIND_META[k].label}
              </option>
            ))}
          </select>
          {kind === 'event' && (
            <input
              className="input"
              type="time"
              value={time}
              onChange={(e) => setTime(e.target.value)}
              aria-label="Time (optional)"
              title="Time (optional)"
            />
          )}
          {kind === 'bill' && (
            <input
              className="input"
              type="number"
              min="0"
              step="1"
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="Amount"
              aria-label="Amount (optional)"
            />
          )}
        </div>
        <button type="submit" className="btn btn-primary cal-add-btn" disabled={!title.trim()}>
          <Icon name="plus" size={15} /> Add entry
        </button>
      </form>
    </aside>
  );
}

/* ------------------------------------------------------------------ */
/* Edit entry window                                                   */
/* ------------------------------------------------------------------ */

interface EntryModalProps {
  entry: CalendarEntry;
  onClose: () => void;
  onSave: (entry: CalendarEntry) => void;
  onDelete: (id: string) => void;
}

function EntryModal({ entry, onClose, onSave, onDelete }: EntryModalProps) {
  const [title, setTitle] = useState(entry.title);
  const [kind, setKind] = useState<EntryKind>(entry.kind);
  const [date, setDate] = useState(entry.date);
  const [time, setTime] = useState(entry.time ?? '');
  const [amount, setAmount] = useState(entry.amount != null ? String(entry.amount) : '');
  const [paid, setPaid] = useState(!!entry.paid);
  const titleRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    titleRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !date) return;
    const next: CalendarEntry = { id: entry.id, title: title.trim(), kind, date };
    if (kind === 'event' && time) next.time = time;
    if (kind === 'bill') {
      if (amount !== '' && !Number.isNaN(Number(amount))) {
        next.amount = Math.max(0, Number(amount));
      }
      next.paid = paid;
    }
    onSave(next);
  };

  const handleDelete = () => {
    if (window.confirm(`Delete “${entry.title}”?`)) onDelete(entry.id);
  };

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="entry-modal-title">
        <header className="modal-head">
          <div>
            <p className="eyebrow">Calendar entry</p>
            <h2 id="entry-modal-title" className="modal-title">
              Edit this <em>entry</em>
            </h2>
          </div>
          <button type="button" className="round-btn" onClick={onClose} aria-label="Close window">
            <Icon name="close" size={16} />
          </button>
        </header>

        <form onSubmit={submit}>
          <div className="field">
            <label htmlFor="entry-title">Title</label>
            <input
              id="entry-title"
              ref={titleRef}
              className="input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={70}
              required
            />
          </div>

          <div className="field-row">
            <div className="field">
              <label htmlFor="entry-kind">Kind</label>
              <select
                id="entry-kind"
                className="select"
                value={kind}
                onChange={(e) => setKind(e.target.value as EntryKind)}
              >
                {ENTRY_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {ENTRY_KIND_META[k].label}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="entry-date">Date</label>
              <input
                id="entry-date"
                className="input"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
              />
            </div>
          </div>

          {kind === 'event' && (
            <div className="field cal-field-narrow">
              <label htmlFor="entry-time">Time (optional)</label>
              <input
                id="entry-time"
                className="input"
                type="time"
                value={time}
                onChange={(e) => setTime(e.target.value)}
              />
            </div>
          )}

          {kind === 'bill' && (
            <div className="field-row">
              <div className="field">
                <label htmlFor="entry-amount">Amount (optional)</label>
                <input
                  id="entry-amount"
                  className="input"
                  type="number"
                  min="0"
                  step="1"
                  inputMode="decimal"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="0"
                />
              </div>
              <div className="field">
                <label htmlFor="entry-paid">Status</label>
                <label className="cal-check" htmlFor="entry-paid">
                  <input
                    id="entry-paid"
                    type="checkbox"
                    checked={paid}
                    onChange={(e) => setPaid(e.target.checked)}
                  />
                  <span>Already paid</span>
                </label>
              </div>
            </div>
          )}

          <footer className="modal-foot split">
            <button type="button" className="btn btn-ghost cal-delete" onClick={handleDelete}>
              <Icon name="trash" size={15} /> Delete
            </button>
            <div className="cal-modal-actions">
              <button type="button" className="btn btn-ghost" onClick={onClose}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" disabled={!title.trim() || !date}>
                <Icon name="check" size={15} /> Save
              </button>
            </div>
          </footer>
        </form>
      </div>
    </div>
  );
}
