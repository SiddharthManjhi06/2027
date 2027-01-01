import { useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { Icon } from '../icons';
import type { IconName } from '../icons';
import { usePlanner } from '../store';
import {
  HABIT_CATEGORIES,
  HABIT_PALETTE,
  HABIT_TYPES,
  type CustomCategory,
  type Habit,
  type HabitSchedule,
  type HabitType,
} from '../types';
import { MONTHS, uid } from '../utils';
import {
  HABIT_ICON_CHOICES,
  HABIT_TEMPLATES,
  addDaysKey,
  bestMonth,
  dayState,
  entryOf,
  habitCategoryColor,
  habitHeatmap,
  habitIcon,
  habitRangeStats,
  habitSchedule,
  habitStats,
  habitTarget,
  habitType,
  habitUnit,
  isScheduledOn,
  isSkipped,
  longDate,
  meetsMinimum,
  removeHabitLog,
  scheduleLabel,
  setLogValue,
  weeklySeries,
  type HabitDayState,
  type HabitHeatCell,
  type HabitTemplate,
} from '../habitLogic';

/* ------------------------------------------------------------------ */
/* Habit create / edit window                                          */
/* ------------------------------------------------------------------ */

const NEW_CAT = '__new';
const ALL_WEEK = [true, true, true, true, true, true, true];
const WEEK_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const WEEK_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const CATEGORY_OPTIONS = [...HABIT_CATEGORIES];

interface Draft {
  name: string;
  detail: string;
  icon: string;
  cat: string;
  type: HabitType;
  target: string;
  unit: string;
  minTarget: string;
  schedule: HabitSchedule;
  week: boolean[];
  intervalDays: string;
  startDate: string;
  endDate: string;
  pausedUntil: string;
  time: string;
  goalId: string;
  afterId: string;
  notes: string;
  graceDays: string;
  newCatName: string;
  newCatColor: string;
}

function draftFrom(h: Habit | null, todayK: string, categories: CustomCategory[]): Draft {
  if (!h) {
    return {
      name: '',
      detail: '',
      icon: 'leaf',
      cat: 'Health',
      type: 'binary',
      target: '1',
      unit: '',
      minTarget: '',
      schedule: 'daily',
      week: [...ALL_WEEK],
      intervalDays: '2',
      startDate: todayK,
      endDate: '',
      pausedUntil: '',
      time: '',
      goalId: '',
      afterId: '',
      notes: '',
      graceDays: '1',
      newCatName: '',
      newCatColor: HABIT_PALETTE[0],
    };
  }
  return {
    name: h.name,
    detail: h.detail ?? '',
    icon: habitIcon(h),
    cat: h.cat,
    type: habitType(h),
    target: String(habitTarget(h)),
    unit: h.unit ?? (habitType(h) === 'duration' ? 'min' : ''),
    minTarget: h.minTarget != null ? String(h.minTarget) : '',
    schedule: habitSchedule(h),
    week: Array.from({ length: 7 }, (_, i) => Boolean(h.week?.[i])),
    intervalDays: String(h.intervalDays ?? 2),
    startDate: h.startDate ?? todayK,
    endDate: h.endDate ?? '',
    pausedUntil: h.pausedUntil ?? '',
    time: h.time ?? '',
    goalId: h.goalId ?? '',
    afterId: h.afterId ?? '',
    notes: h.notes ?? '',
    graceDays: String(h.graceDays ?? 1),
    newCatName: '',
    newCatColor: categories.find((c) => c.name === h.cat)?.color ?? HABIT_PALETTE[0],
  };
}

export interface HabitModalProps {
  habit: Habit | null;
  todayK: string;
  onClose: () => void;
  onSaved: (message: string) => void;
}

export function HabitModal({ habit, todayK, onClose, onSaved }: HabitModalProps) {
  const { state, update } = usePlanner();
  const [draft, setDraft] = useState<Draft>(() => draftFrom(habit, todayK, state.categories));
  const [error, setError] = useState('');
  const nameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    nameRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => {
    setDraft((d) => ({ ...d, [key]: value }));
    if (error) setError('');
  };

  const catOptions = useMemo(() => {
    const names = [...CATEGORY_OPTIONS, ...state.categories.map((c) => c.name)];
    for (const h of state.habits) if (!names.includes(h.cat)) names.push(h.cat);
    if (draft.cat && draft.cat !== NEW_CAT && !names.includes(draft.cat)) names.push(draft.cat);
    return [...new Set(names)];
  }, [state.categories, state.habits, draft.cat]);

  const changeType = (type: HabitType) => {
    setDraft((d) => {
      if (type === 'binary') return { ...d, type, target: '1', unit: '', minTarget: '' };
      if (type === 'rating') return { ...d, type, target: '5', unit: '', minTarget: '' };
      if (type === 'duration') {
        const t = Number(d.target);
        return { ...d, type, target: d.type === 'duration' && t > 0 ? d.target : '20', unit: d.unit || 'min' };
      }
      return { ...d, type, target: d.type === 'number' && Number(d.target) > 0 ? d.target : '1', unit: d.unit === 'min' ? '' : d.unit };
    });
    if (error) setError('');
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const name = draft.name.trim();
    if (!name) {
      setError('Give the habit a name.');
      nameRef.current?.focus();
      return;
    }
    const type = draft.type;
    let target = 1;
    let unitVal: string | undefined;
    let minTarget: number | undefined;

    if (type === 'number' || type === 'duration') {
      target = Number(draft.target.replace(',', '.'));
      if (!Number.isFinite(target) || target <= 0) {
        setError('Enter a target above 0.');
        return;
      }
      if (target > 100000) {
        setError('That target is too large. Use a number below 100,000.');
        return;
      }
      target = Math.round(target * 100) / 100;
      unitVal = (draft.unit.trim() || (type === 'duration' ? 'min' : '')) || undefined;
      if (draft.minTarget.trim() !== '') {
        const m = Number(draft.minTarget.replace(',', '.'));
        if (!Number.isFinite(m) || m <= 0) {
          setError('The minimum version must be a number above 0.');
          return;
        }
        if (m > target) {
          setError('The minimum version cannot be more than the full target.');
          return;
        }
        minTarget = Math.round(m * 100) / 100;
      }
    }

    const schedule = draft.schedule;
    let week = [...ALL_WEEK];
    let intervalDays = 2;
    if (schedule === 'weekdays') {
      week = [...draft.week];
      if (!week.some(Boolean)) {
        setError('Pick at least one day for this habit.');
        return;
      }
    } else if (schedule === 'interval') {
      intervalDays = Math.round(Number(draft.intervalDays));
      if (!Number.isFinite(intervalDays) || intervalDays < 2) {
        setError('“Every N days” needs a whole number of 2 or more.');
        return;
      }
      if (intervalDays > 365) {
        setError('Use an interval of 365 days or less.');
        return;
      }
      week = Array.from({ length: 7 }, (_, i) => i === 0); // first weekday is the anchor
    }

    const startDate = draft.startDate || todayK;
    if (draft.endDate && draft.endDate < startDate) {
      setError('The end date cannot be before the start date.');
      return;
    }

    let cat = draft.cat;
    let nextCategories = state.categories;
    if (cat === NEW_CAT) {
      const customName = draft.newCatName.trim();
      if (!customName) {
        setError('Give the new category a name.');
        return;
      }
      const builtin = CATEGORY_OPTIONS.find((c) => c.toLowerCase() === customName.toLowerCase());
      const existing = state.categories.find((c) => c.name.toLowerCase() === customName.toLowerCase());
      if (builtin) cat = builtin;
      else if (existing) cat = existing.name;
      else {
        cat = customName;
        nextCategories = [...state.categories, { name: customName, color: draft.newCatColor }];
      }
    }

    const saved: Habit = {
      id: habit?.id ?? uid('h'),
      name,
      detail: draft.detail.trim(),
      cat: cat || 'Personal Growth',
      week,
      streak: habit?.streak ?? 0,
      type,
      target,
      unit: unitVal,
      minTarget,
      icon: draft.icon,
      time: draft.time || undefined,
      schedule,
      intervalDays: schedule === 'interval' ? intervalDays : undefined,
      startDate,
      endDate: draft.endDate || undefined,
      pausedUntil: draft.pausedUntil || undefined,
      goalId: draft.goalId || undefined,
      afterId: draft.afterId && draft.afterId !== habit?.id ? draft.afterId : undefined,
      notes: draft.notes.trim() || undefined,
      graceDays: Math.min(3, Math.max(0, Math.round(Number(draft.graceDays) || 0))),
      archived: habit?.archived ?? false,
      createdAt: habit?.createdAt ?? todayK,
    };

    update((s) => ({
      ...s,
      categories: nextCategories,
      habits: habit ? s.habits.map((h) => (h.id === habit.id ? saved : h)) : [...s.habits, saved],
    }));
    onSaved(habit ? `Saved “${name}”.` : `Added “${name}”.`);
  };

  const goals = state.goals;
  const otherHabits = state.habits.filter((h) => h.id !== habit?.id && !h.archived);
  const numeric = draft.type === 'number' || draft.type === 'duration';

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal hb-modal" role="dialog" aria-modal="true" aria-labelledby="habit-modal-title">
        <header className="modal-head">
          <div>
            <p className="eyebrow">{habit ? 'Edit habit' : 'New habit'}</p>
            <h2 id="habit-modal-title" className="modal-title">
              {habit ? (
                <>Shape the <em>practice.</em></>
              ) : (
                <>Start <em>small.</em></>
              )}
            </h2>
          </div>
          <button type="button" className="round-btn" onClick={onClose} aria-label="Close window">
            <Icon name="close" size={16} />
          </button>
        </header>

        <form onSubmit={submit} noValidate>
          <div className="field">
            <label htmlFor="hb-name">Habit name</label>
            <input
              id="hb-name"
              ref={nameRef}
              className="input"
              value={draft.name}
              onChange={(e) => set('name', e.target.value)}
              placeholder="e.g. Read 20 pages"
              maxLength={60}
              required
            />
          </div>

          <div className="field">
            <label htmlFor="hb-detail">Description (optional)</label>
            <input
              id="hb-detail"
              className="input"
              value={draft.detail}
              onChange={(e) => set('detail', e.target.value)}
              placeholder="A short note that makes the habit easy to start"
              maxLength={90}
            />
          </div>

          <div className="field">
            <label htmlFor="hb-icon">Icon</label>
            <div className="hb-icon-grid" id="hb-icon" role="group" aria-label="Habit icon">
              {HABIT_ICON_CHOICES.map((ic) => (
                <button
                  key={ic}
                  type="button"
                  className={`hb-icon-opt ${draft.icon === ic ? 'on' : ''}`}
                  onClick={() => set('icon', ic)}
                  aria-pressed={draft.icon === ic}
                  aria-label={ic}
                  title={ic}
                >
                  <Icon name={ic} size={17} />
                </button>
              ))}
            </div>
          </div>

          <div className="field-row">
            <div className="field">
              <label htmlFor="hb-cat">Category</label>
              <select
                id="hb-cat"
                className="select"
                value={draft.cat}
                onChange={(e) => set('cat', e.target.value)}
              >
                {catOptions.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
                <option value={NEW_CAT}>＋ New category…</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="hb-type">Tracking type</label>
              <select
                id="hb-type"
                className="select"
                value={draft.type}
                onChange={(e) => changeType(e.target.value as HabitType)}
              >
                {HABIT_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {draft.cat === NEW_CAT && (
            <div className="field-row hb-newcat">
              <div className="field">
                <label htmlFor="hb-newcat">New category name</label>
                <input
                  id="hb-newcat"
                  className="input"
                  value={draft.newCatName}
                  onChange={(e) => set('newCatName', e.target.value)}
                  placeholder="e.g. Creativity"
                  maxLength={28}
                />
              </div>
              <div className="field">
                <span className="hb-field-label">Colour</span>
                <div className="hb-swatches" role="group" aria-label="Category colour">
                  {HABIT_PALETTE.map((c) => (
                    <button
                      key={c}
                      type="button"
                      className={`hb-swatch ${draft.newCatColor === c ? 'on' : ''}`}
                      style={{ background: c }}
                      onClick={() => set('newCatColor', c)}
                      aria-pressed={draft.newCatColor === c}
                      aria-label={`Colour ${c}`}
                    />
                  ))}
                </div>
              </div>
            </div>
          )}

          <p className="hb-type-hint">{HABIT_TYPES.find((t) => t.value === draft.type)?.hint}</p>

          {numeric && (
            <div className="field-row">
              <div className="field">
                <label htmlFor="hb-target">Full target</label>
                <input
                  id="hb-target"
                  className="input"
                  type="number"
                  inputMode="decimal"
                  min={0.5}
                  step="any"
                  value={draft.target}
                  onChange={(e) => set('target', e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="hb-unit">{draft.type === 'duration' ? 'Unit (minutes)' : 'Unit (optional)'}</label>
                <input
                  id="hb-unit"
                  className="input"
                  value={draft.unit}
                  onChange={(e) => set('unit', e.target.value)}
                  placeholder={draft.type === 'duration' ? 'min' : 'pages, glasses, reps…'}
                  maxLength={14}
                />
              </div>
            </div>
          )}

          {numeric && (
            <div className="field hb-narrow">
              <label htmlFor="hb-min">Minimum version (optional)</label>
              <input
                id="hb-min"
                className="input"
                type="number"
                inputMode="decimal"
                min={0.5}
                step="any"
                value={draft.minTarget}
                onChange={(e) => set('minTarget', e.target.value)}
                placeholder="A small version for hard days"
              />
              <p className="hb-field-help">
                Reaching the minimum keeps your streak alive, but only the full target counts as complete.
              </p>
            </div>
          )}

          <div className="field">
            <span className="hb-field-label">Schedule</span>
            <div className="hb-seg" role="radiogroup" aria-label="Schedule">
              {(
                [
                  ['daily', 'Every day'],
                  ['weekdays', 'Chosen days'],
                  ['interval', 'Every N days'],
                ] as [HabitSchedule, string][]
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={draft.schedule === value}
                  className={draft.schedule === value ? 'on' : ''}
                  onClick={() => set('schedule', value)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {draft.schedule === 'weekdays' && (
            <div className="field">
              <span className="hb-field-label">Days</span>
              <div className="hb-week-pick" role="group" aria-label="Days of the week">
                {WEEK_LETTERS.map((letter, i) => (
                  <button
                    key={i}
                    type="button"
                    className={draft.week[i] ? 'on' : ''}
                    aria-pressed={draft.week[i]}
                    aria-label={WEEK_NAMES[i]}
                    title={WEEK_NAMES[i]}
                    onClick={() =>
                      set(
                        'week',
                        draft.week.map((v, idx) => (idx === i ? !v : v)),
                      )
                    }
                  >
                    {letter}
                  </button>
                ))}
              </div>
            </div>
          )}

          {draft.schedule === 'interval' && (
            <div className="field hb-narrow">
              <label htmlFor="hb-interval">Repeat every … days</label>
              <input
                id="hb-interval"
                className="input"
                type="number"
                min={2}
                max={365}
                step={1}
                value={draft.intervalDays}
                onChange={(e) => set('intervalDays', e.target.value)}
              />
              <p className="hb-field-help">Days between repeats count from the start date.</p>
            </div>
          )}

          <div className="field-row">
            <div className="field">
              <label htmlFor="hb-start">Start date</label>
              <input
                id="hb-start"
                className="input"
                type="date"
                value={draft.startDate}
                onChange={(e) => set('startDate', e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="hb-end">End date (optional)</label>
              <input
                id="hb-end"
                className="input"
                type="date"
                value={draft.endDate}
                onChange={(e) => set('endDate', e.target.value)}
              />
            </div>
          </div>

          <div className="field-row">
            <div className="field">
              <label htmlFor="hb-time">Preferred time (optional)</label>
              <input
                id="hb-time"
                className="input"
                type="time"
                value={draft.time}
                onChange={(e) => set('time', e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="hb-pause">Pause until (optional)</label>
              <input
                id="hb-pause"
                className="input"
                type="date"
                value={draft.pausedUntil}
                onChange={(e) => set('pausedUntil', e.target.value)}
              />
            </div>
          </div>
          <div className="field-row">
            <div className="field">
              <label htmlFor="hb-grace">Streak forgiveness</label>
              <select
                id="hb-grace"
                className="select"
                value={draft.graceDays}
                onChange={(e) => set('graceDays', e.target.value)}
              >
                <option value="0">No grace days — a miss restarts the streak</option>
                <option value="1">Forgive 1 missed day in a row (default)</option>
                <option value="2">Forgive 2 missed days in a row</option>
                <option value="3">Forgive 3 missed days in a row</option>
              </select>
            </div>
          </div>
          <p className="hb-field-help hb-help-block">
            Preferred time is a cue on Today. If reminders are enabled in Settings, Northlight can also send a
            browser notification at this time while it is open. Paused days are rest days, never misses.
          </p>

          <div className="field-row">
            <div className="field">
              <label htmlFor="hb-goal">Supports a goal (optional)</label>
              <select
                id="hb-goal"
                className="select"
                value={draft.goalId}
                onChange={(e) => set('goalId', e.target.value)}
              >
                <option value="">No goal</option>
                {goals.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.title}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="hb-after">Stack after (optional)</label>
              <select
                id="hb-after"
                className="select"
                value={draft.afterId}
                onChange={(e) => set('afterId', e.target.value)}
              >
                <option value="">Nothing before it</option>
                {otherHabits.map((h) => (
                  <option key={h.id} value={h.id}>
                    After {h.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="field">
            <label htmlFor="hb-notes">Notes (optional)</label>
            <textarea
              id="hb-notes"
              className="textarea"
              rows={2}
              value={draft.notes}
              onChange={(e) => set('notes', e.target.value)}
              placeholder="Your if-then plan, cues, or what you learned"
              maxLength={500}
            />
          </div>

          {error && (
            <p className="hb-error" role="alert">
              {error}
            </p>
          )}

          <footer className="modal-foot">
            <button type="button" className="btn btn-ghost" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary">
              <Icon name="check" size={15} /> {habit ? 'Save changes' : 'Add habit'}
            </button>
          </footer>
        </form>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Template window                                                     */
/* ------------------------------------------------------------------ */

export interface TemplateModalProps {
  todayK: string;
  onClose: () => void;
  onApplied: (message: string) => void;
}

export function TemplateModal({ todayK, onClose, onApplied }: TemplateModalProps) {
  const { state, update } = usePlanner();
  const [picked, setPicked] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const apply = (tpl: HabitTemplate) => {
    const existing = new Set(state.habits.filter((h) => !h.archived).map((h) => h.name.toLowerCase()));
    const fresh: Habit[] = [];
    for (const t of tpl.habits) {
      if (existing.has(t.name.toLowerCase())) continue;
      const allWeek = t.week.every(Boolean);
      fresh.push({
        id: uid('h'),
        name: t.name,
        detail: t.detail,
        cat: t.cat,
        week: [...t.week],
        streak: 0,
        type: t.type,
        target: t.target ?? (t.type === 'rating' ? 5 : t.type === 'duration' ? 20 : 1),
        unit: t.unit,
        minTarget: t.minTarget,
        icon: t.icon,
        time: t.time,
        schedule: allWeek ? 'daily' : 'weekdays',
        startDate: todayK,
        archived: false,
        createdAt: todayK,
      });
    }
    if (fresh.length === 0) {
      onApplied(`“${tpl.name}” is already in your list.`);
      onClose();
      return;
    }
    update((s) => ({ ...s, habits: [...s.habits, ...fresh] }));
    onApplied(`Added ${fresh.length} ${fresh.length === 1 ? 'habit' : 'habits'} from “${tpl.name}”. You can edit them.`);
    onClose();
  };

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal hb-modal hb-tpl-modal" role="dialog" aria-modal="true" aria-labelledby="hb-tpl-title">
        <header className="modal-head">
          <div>
            <p className="eyebrow">Templates</p>
            <h2 id="hb-tpl-title" className="modal-title">
              A place to <em>begin.</em>
            </h2>
            <p className="card-sub">Each template adds editable habits. Nothing is locked in.</p>
          </div>
          <button type="button" className="round-btn" onClick={onClose} aria-label="Close window">
            <Icon name="close" size={16} />
          </button>
        </header>
        <div className="hb-tpl-list">
          {HABIT_TEMPLATES.map((tpl) => (
            <article key={tpl.id} className="hb-tpl">
              <span className="hb-tpl-icon">
                <Icon name={tpl.icon as IconName} size={18} />
              </span>
              <div className="hb-tpl-body">
                <h3>{tpl.name}</h3>
                <p>{tpl.blurb}</p>
                <ul>
                  {tpl.habits.map((h) => (
                    <li key={h.name}>{h.name}</li>
                  ))}
                </ul>
              </div>
              <button
                type="button"
                className="btn btn-ghost hb-tpl-add"
                onClick={() => {
                  setPicked(tpl.id);
                  apply(tpl);
                }}
                aria-label={`Use the ${tpl.name} template`}
                disabled={picked === tpl.id}
              >
                <Icon name="plus" size={14} /> Use
              </button>
            </article>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Habit detail window                                                 */
/* ------------------------------------------------------------------ */

const STATE_TEXT: Record<HabitHeatCell['state'], string> = {
  none: 'Not planned',
  done: 'Done',
  minimum: 'Minimum met',
  part: 'In progress',
  skipped: 'Rest day',
  missed: 'Missed',
  open: 'Still open today',
  unscheduled: 'Not planned',
  future: 'Upcoming',
};

export interface HabitDetailModalProps {
  habitId: string;
  todayK: string;
  onClose: () => void;
  onEdit: (habit: Habit) => void;
  onMessage: (message: string) => void;
}

export function HabitDetailModal({ habitId, todayK, onClose, onEdit, onMessage }: HabitDetailModalProps) {
  const { state, update } = usePlanner();
  const habit = state.habits.find((h) => h.id === habitId);
  const log = state.habitLog;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const stats = useMemo(() => (habit ? habitStats(habit, log, todayK) : null), [habit, log, todayK]);
  const cols = useMemo(() => (habit ? habitHeatmap(habit, log, todayK, 16, todayK) : []), [habit, log, todayK]);
  const weeks = useMemo(() => (habit ? weeklySeries([habit], log, todayK, 8) : []), [habit, log, todayK]);
  const best = useMemo(() => (habit ? bestMonth([habit], log, todayK) : null), [habit, log, todayK]);

  if (!habit || !stats) return null;

  const color = habitCategoryColor(habit.cat, state.categories);
  const type = habitType(habit);
  const unit = habitUnit(habit);
  const target = habitTarget(habit);
  const numeric = type === 'number' || type === 'duration';
  const goal = state.goals.find((g) => g.id === habit.goalId);
  const stacked = state.habits.find((h) => h.id === habit.afterId);

  const setDay = (key: string, action: 'done' | 'clear' | 'rest') => {
    update((s) => {
      if (action === 'clear') return { ...s, habitLog: setLogValue(s.habitLog, habit.id, key, 0) };
      if (action === 'rest') return { ...s, habitLog: setLogValue(s.habitLog, habit.id, key, 0, true) };
      const cur = entryOf(s.habitLog, habit.id, key);
      const val = Math.max(cur?.value ?? 0, type === 'binary' || type === 'rating' ? 1 : target);
      return { ...s, habitLog: setLogValue(s.habitLog, habit.id, key, val) };
    });
  };

  const toggleArchive = () => {
    const next = !habit.archived;
    update((s) => ({
      ...s,
      habits: s.habits.map((h) => (h.id === habit.id ? { ...h, archived: next } : h)),
    }));
    onMessage(next ? `Archived “${habit.name}”. Its history is kept.` : `Restored “${habit.name}”.`);
    if (next) onClose();
  };

  const removeHabit = () => {
    if (!window.confirm(`Delete “${habit.name}” and all of its history? This cannot be undone.`)) return;
    update((s) => ({
      ...s,
      habits: s.habits.filter((h) => h.id !== habit.id),
      habitLog: removeHabitLog(s.habitLog, habit.id),
      // Habits stacked after this one lose their anchor.
    }));
    onMessage(`Deleted “${habit.name}”.`);
    onClose();
  };

  const recent: string[] = [];
  for (let i = 0; i < 14; i += 1) {
    const key = addDaysKey(todayK, -i);
    if (isScheduledOn(habit, key) || entryOf(log, habit.id, key)) recent.push(key);
  }

  const monthLabels = cols.map((col, i) => {
    const d = col[0].key;
    if (i === 0) return MONTHS[Number(d.slice(5, 7)) - 1].slice(0, 3);
    return d.slice(5, 7) !== cols[i - 1][0].key.slice(5, 7) ? MONTHS[Number(d.slice(5, 7)) - 1].slice(0, 1) : '';
  });

  const yearDone = habitRangeStats(habit, log, addDaysKey(todayK, -364), todayK, todayK);

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="modal hb-modal hb-detail-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="hb-detail-title"
        style={{ '--hb-cat': color } as CSSProperties}
      >
        <header className="hb-detail-head">
          <span className="hb-card-icon big">
            <Icon name={habitIcon(habit)} size={22} />
          </span>
          <div className="hb-detail-title">
            <p className="eyebrow">
              {habit.cat} · {habit.archived ? 'Archived' : scheduleLabel(habit)}
            </p>
            <h2 id="hb-detail-title">{habit.name}</h2>
            {habit.detail && <p className="hb-detail-sub">{habit.detail}</p>}
          </div>
          <button type="button" className="round-btn" onClick={onClose} aria-label="Close habit details">
            <Icon name="close" size={16} />
          </button>
        </header>

        <div className="hb-detail-actions">
          <button type="button" className="btn btn-ghost" onClick={() => onEdit(habit)}>
            <Icon name="pencil" size={14} /> Edit habit
          </button>
          <button type="button" className="btn btn-ghost" onClick={toggleArchive}>
            <Icon name="archive" size={14} /> {habit.archived ? 'Restore' : 'Archive'}
          </button>
          <button type="button" className="btn btn-ghost hb-danger" onClick={removeHabit}>
            <Icon name="trash" size={14} /> Delete
          </button>
        </div>

        <div className="hb-detail-stats">
          <div>
            <span className="hb-stat-label">Current streak</span>
            <b>{stats.current}<small> days</small></b>
          </div>
          <div>
            <span className="hb-stat-label">Longest streak</span>
            <b>{stats.longest}<small> days</small></b>
          </div>
          <div>
            <span className="hb-stat-label">Consistency</span>
            <b>{stats.consistency}<small>%</small></b>
          </div>
          <div>
            <span className="hb-stat-label">Done days</span>
            <b>{stats.doneDays}<small> of {stats.scheduledDays}</small></b>
          </div>
          <div>
            <span className="hb-stat-label">Full targets</span>
            <b>{stats.fullDays}<small> days</small></b>
          </div>
          <div>
            <span className="hb-stat-label">Missed · rest</span>
            <b>{stats.missedDays}<small> · {stats.skippedDays} rest</small></b>
          </div>
        </div>
        <p className="hb-detail-note">
          {best ? `Best month so far: ${best.label} at ${best.rate}%. ` : ''}
          Last 12 months: {yearDone.done} of {yearDone.scheduled} due days done ({yearDone.consistency}%).
          Minimum days keep a streak. Full targets count as complete.
        </p>

        <section className="hb-detail-section">
          <div className="hb-mini-head">
            <span className="mini-label">Last 16 weeks</span>
            <span className="hb-legend">
              <i className="hb-cell s-done" /> done
              <i className="hb-cell s-minimum" /> minimum
              <i className="hb-cell s-skipped" /> rest
              <i className="hb-cell s-missed" /> missed
            </span>
          </div>
          <div className="hb-heat-labels" aria-hidden="true">
            {monthLabels.map((l, i) => (
              <span key={i}>{l}</span>
            ))}
          </div>
          <div className="hb-heat-wrap">
            <div className="hb-heat-days" aria-hidden="true">
              {['M', '', 'W', '', 'F', '', 'S'].map((d, i) => (
                <span key={i}>{d}</span>
              ))}
            </div>
            <div className="hb-heat hb-heat-lg" role="img" aria-label={`16 week activity grid for ${habit.name}: ${stats.doneDays} done days out of ${stats.scheduledDays} due`}>
              {cols.map((col) =>
                col.map((cell) => (
                  <i
                    key={cell.key}
                    className={`hb-cell s-${cell.state}`}
                    title={`${longDate(cell.key)} · ${STATE_TEXT[cell.state]}`}
                  />
                )),
              )}
            </div>
          </div>
        </section>

        <section className="hb-detail-section">
          <p className="mini-label">Last 8 weeks</p>
          <div className="hb-vbars small" role="img" aria-label="Weekly follow-through for the last 8 weeks">
            {weeks.map((w) => (
              <div key={w.startKey} className={`hb-vcol ${w.isCurrent ? 'current' : ''}`} title={`${w.fullLabel}: ${w.rate}% (${w.done} of ${w.scheduled})`}>
                <span className="hb-vval">{w.scheduled > 0 ? `${w.rate}%` : '–'}</span>
                <div className="hb-vtrack">
                  <i style={{ height: `${w.scheduled > 0 ? Math.max(4, w.rate) : 0}%` }} />
                </div>
                <span className="hb-vlabel">{w.label}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="hb-detail-section">
          <p className="mini-label">Recent records</p>
          {recent.length === 0 ? (
            <p className="empty-note">No scheduled days yet. Records will appear here.</p>
          ) : (
            <ul className="hb-records">
              {recent.map((key) => {
                const st = dayState(habit, log, key, todayK);
                const entry = entryOf(log, habit.id, key);
                const detail =
                  numeric && entry && entry.value > 0 && !isSkipped(entry)
                    ? ` · ${entry.value} of ${target} ${unit}`
                    : '';
                return (
                  <li key={key} className={`hb-record s-${st}`}>
                    <span className="hb-record-date">{longDate(key)}</span>
                    <span className={`hb-record-state s-${st}`}>
                      {STATE_TEXT[st]}
                      {detail}
                    </span>
                    <span className="hb-record-actions">
                      <button
                        type="button"
                        className="round-btn tiny"
                        onClick={() => setDay(key, meetsMinimum(habit, entry) ? 'clear' : 'done')}
                        aria-label={`${meetsMinimum(habit, entry) ? 'Clear record for' : 'Mark done for'} ${longDate(key)}`}
                        title={meetsMinimum(habit, entry) ? 'Clear this record' : 'Mark done'}
                      >
                        <Icon name="check" size={13} />
                      </button>
                      {isScheduledOn(habit, key) && (
                        <button
                          type="button"
                          className={`round-btn tiny ${isSkipped(entry) ? 'on' : ''}`}
                          onClick={() => setDay(key, isSkipped(entry) ? 'clear' : 'rest')}
                          aria-pressed={isSkipped(entry)}
                          aria-label={`${isSkipped(entry) ? 'Remove rest day for' : 'Mark rest day for'} ${longDate(key)}`}
                          title="Rest day (not counted as missed)"
                        >
                          <Icon name="moon" size={13} />
                        </button>
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="hb-detail-section hb-detail-facts">
          <dl>
            <div>
              <dt>Schedule</dt>
              <dd>{scheduleLabel(habit)}</dd>
            </div>
            <div>
              <dt>Target</dt>
              <dd>
                {type === 'binary'
                  ? 'Yes or no'
                  : type === 'rating'
                    ? 'Rating 1–5'
                    : `${target} ${unit}${habit.minTarget ? ` · minimum ${habit.minTarget} ${unit}` : ''}`}
              </dd>
            </div>
            <div>
              <dt>Started</dt>
              <dd>{habit.startDate ? longDate(habit.startDate) : '—'}</dd>
            </div>
            <div>
              <dt>Cue time</dt>
              <dd>{habit.time ? `${habit.time} (in-app cue)` : 'No set time'}</dd>
            </div>
            <div>
              <dt>Goal</dt>
              <dd>{goal ? goal.title : 'Not linked'}</dd>
            </div>
            <div>
              <dt>Stack</dt>
              <dd>{stacked ? `After ${stacked.name}` : 'Starts on its own'}</dd>
            </div>
          </dl>
          {habit.notes && (
            <>
              <p className="mini-label">Notes</p>
              <p className="hb-notes">{habit.notes}</p>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
