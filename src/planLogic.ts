import type {
  DailyShutdown,
  FutureLetter,
  Goal,
  GrowthProfile,
  Habit,
  LifeArea,
  LifeAreaSnapshot,
  MonthPlan,
  PlannerState,
  QuarterPlan,
  Task,
  WeekPlan,
  YearVision,
} from './types';
import { addDaysKey, diffDays, habitRangeStats, weekStartKey } from './habitLogic';
import { closingGoals, goalDeadlineKey, goalHealth, goalPercent } from './goalLogic';
import { focusRangeTotals } from './focusLogic';
import { formatDateKey, dayKey, parseDayKey } from './utils';
import { computeAchievements } from './achievements';

/* ------------------------------------------------------------------ */
/* Version 4: annual execution system (pure logic)                     */
/* Year vision -> life areas -> goals -> quarter -> month -> week/day  */
/* ------------------------------------------------------------------ */

export const DEFAULT_GOAL_YEAR = 2027;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isRecord(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function str(v: unknown, max = 2000): string {
  return typeof v === 'string' ? v.slice(0, max) : '';
}

function dateOr(v: unknown): string | undefined {
  return typeof v === 'string' && DATE_RE.test(v) ? v : undefined;
}

function numOr(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function idOr(v: unknown, fallback: string): string {
  return typeof v === 'string' && v.trim() ? v.trim().slice(0, 80) : fallback;
}

/* ------------------------------ defaults --------------------------- */

export function emptyVisionMilestone(title: string, id: string): YearVision['milestones'][number] {
  return { id, title: title.slice(0, 140), done: false };
}

export function emptyVision(year: number): YearVision {
  return {
    year,
    theme: '',
    statement: '',
    priorities: ['', '', '', '', ''],
    milestones: [],
    stopDoing: '',
    learning: '',
    experiences: '',
    successDefinition: '',
    reflection: '',
  };
}

export const LIFE_AREA_PRESETS: { name: string; color: string }[] = [
  { name: 'Health', color: '#c97258' },
  { name: 'Fitness', color: '#ad6245' },
  { name: 'Career', color: '#54749b' },
  { name: 'Learning', color: '#8370ad' },
  { name: 'Money', color: '#b38a3c' },
  { name: 'Relationships', color: '#bf6a84' },
  { name: 'Mind', color: '#7f9275' },
  { name: 'Play', color: '#4a8d8c' },
];

export function defaultLifeAreas(): LifeArea[] {
  return LIFE_AREA_PRESETS.map((p, i) => ({ id: `area-${i + 1}`, name: p.name, color: p.color, rating: 5, target: 7 }));
}

export function emptyQuarterPlan(quarter: number): QuarterPlan {
  return { quarter, priorities: ['', '', ''], habitIds: [], review: { wentWell: '', lessons: '', change: '' } };
}

export function emptyMonthPlan(): MonthPlan {
  return {
    priorities: ['', '', ''],
    targets: [],
    habitIds: [],
    constraints: '',
    events: '',
    review: { wentWell: '', neglected: '', change: '' },
  };
}

export function emptyWeekPlan(): WeekPlan {
  return { topThree: ['', '', ''], notes: '' };
}

export function emptyShutdown(): DailyShutdown {
  return { completed: '', remains: '', learned: '', tomorrow: '', firstPriority: '', savedAt: '' };
}

export const DEFAULT_PROFILE: GrowthProfile = {
  workingHours: 'standard',
  availableMinutes: 240,
  energyPattern: 'morning',
  planningStyle: 'balanced',
  weeklyFocusTarget: 10,
};

/* ------------------------------ sanitisers ------------------------- */

export function sanitiseVision(raw: unknown, year: number): YearVision | null {
  if (!isRecord(raw)) return null;
  const base = emptyVision(year);
  const priorities: string[] = [];
  if (Array.isArray(raw.priorities)) {
    for (let i = 0; i < 5; i += 1) priorities.push(str(raw.priorities[i], 160));
  } else priorities.push(...base.priorities);
  const milestones: YearVision['milestones'] = [];
  if (Array.isArray(raw.milestones)) {
    for (const m of raw.milestones.slice(0, 30)) {
      if (!isRecord(m) || typeof m.title !== 'string' || !m.title.trim()) continue;
      const item: YearVision['milestones'][number] = { id: idOr(m.id, `vm-${milestones.length + 1}`), title: m.title.trim().slice(0, 140), done: Boolean(m.done) };
      const date = dateOr(m.date);
      if (date) item.date = date;
      milestones.push(item);
    }
  }
  return {
    year,
    theme: str(raw.theme, 60),
    statement: str(raw.statement, 2000),
    priorities,
    milestones,
    stopDoing: str(raw.stopDoing, 1000),
    learning: str(raw.learning, 1000),
    experiences: str(raw.experiences, 1000),
    successDefinition: str(raw.successDefinition, 1000),
    reflection: str(raw.reflection, 3000),
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : undefined,
  };
}

export function cleanVisions(raw: unknown): Record<string, YearVision> {
  const out: Record<string, YearVision> = {};
  if (!isRecord(raw)) return out;
  for (const [key, value] of Object.entries(raw)) {
    if (!/^\d{4}$/.test(key)) continue;
    const v = sanitiseVision(value, Number(key));
    if (v) out[key] = v;
  }
  return out;
}

function cleanColor(v: unknown, fallback: string): string {
  return typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v : fallback;
}

export function sanitiseLifeArea(raw: unknown, index: number): LifeArea | null {
  if (!isRecord(raw)) return null;
  const name = str(raw.name, 40).trim();
  if (!name) return null;
  const rating = Math.min(10, Math.max(0, Math.round(numOr(raw.rating, 5))));
  const target = Math.min(10, Math.max(0, Math.round(numOr(raw.target, 7))));
  return {
    id: idOr(raw.id, `area-${index + 1}`),
    name,
    color: cleanColor(raw.color, LIFE_AREA_PRESETS[index % LIFE_AREA_PRESETS.length].color),
    rating,
    target,
    note: str(raw.note, 300) || undefined,
  };
}

export function cleanLifeAreas(raw: unknown, fallback: LifeArea[]): LifeArea[] {
  if (!Array.isArray(raw)) return fallback;
  const out: LifeArea[] = [];
  const seen = new Set<string>();
  raw.forEach((item, i) => {
    const a = sanitiseLifeArea(item, i);
    if (a && !seen.has(a.id)) {
      seen.add(a.id);
      out.push(a);
    }
  });
  return out.slice(0, 12);
}

export function cleanLifeHistory(raw: unknown): LifeAreaSnapshot[] {
  if (!Array.isArray(raw)) return [];
  const out: LifeAreaSnapshot[] = [];
  for (const item of raw.slice(-120)) {
    if (!isRecord(item)) continue;
    const date = dateOr(item.date);
    if (!date || !isRecord(item.ratings)) continue;
    const ratings: Record<string, number> = {};
    for (const [id, value] of Object.entries(item.ratings)) {
      if (typeof value === 'number' && Number.isFinite(value)) ratings[id] = Math.min(10, Math.max(0, Math.round(value)));
    }
    out.push({ date, ratings });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

function cleanStringList(v: unknown, count: number, max: number): string[] {
  const out: string[] = [];
  for (let i = 0; i < count; i += 1) out.push(Array.isArray(v) ? str(v[i], max) : '');
  return out;
}

export function sanitiseQuarterPlan(raw: unknown, quarter: number): QuarterPlan | null {
  if (!isRecord(raw)) return null;
  const review = isRecord(raw.review) ? raw.review : {};
  const expected = raw.expectedHours;
  const plan: QuarterPlan = {
    quarter,
    priorities: cleanStringList(raw.priorities, 3, 160),
    habitIds: Array.isArray(raw.habitIds) ? [...new Set(raw.habitIds.filter((x): x is string => typeof x === 'string'))].slice(0, 20) : [],
    review: { wentWell: str(review.wentWell, 1500), lessons: str(review.lessons, 1500), change: str(review.change, 1500) },
  };
  if (typeof expected === 'number' && Number.isFinite(expected) && expected > 0) plan.expectedHours = Math.min(10000, Math.round(expected));
  return plan;
}

export function cleanQuarterPlans(raw: unknown): Record<string, QuarterPlan[]> {
  const out: Record<string, QuarterPlan[]> = {};
  if (!isRecord(raw)) return out;
  for (const [year, list] of Object.entries(raw)) {
    if (!/^\d{4}$/.test(year)) continue;
    const plans: QuarterPlan[] = [0, 1, 2, 3].map((q) => emptyQuarterPlan(q));
    if (Array.isArray(list)) {
      for (const item of list) {
        if (!isRecord(item)) continue;
        const q = Math.round(numOr(item.quarter, -1));
        if (q < 0 || q > 3) continue;
        const p = sanitiseQuarterPlan(item, q);
        if (p) plans[q] = p;
      }
    }
    out[year] = plans;
  }
  return out;
}

export function sanitiseMonthPlan(raw: unknown): MonthPlan | null {
  if (!isRecord(raw)) return null;
  const review = isRecord(raw.review) ? raw.review : {};
  const targets: MonthPlan['targets'] = [];
  if (Array.isArray(raw.targets)) {
    for (const t of raw.targets.slice(0, 20)) {
      if (!isRecord(t) || typeof t.goalId !== 'string' || !t.goalId) continue;
      const value = numOr(t.targetValue, NaN);
      if (!Number.isFinite(value)) continue;
      targets.push({ goalId: t.goalId, targetValue: Math.round(value * 100) / 100, note: str(t.note, 200) || undefined });
    }
  }
  return {
    priorities: cleanStringList(raw.priorities, 3, 160),
    targets,
    habitIds: Array.isArray(raw.habitIds) ? [...new Set(raw.habitIds.filter((x): x is string => typeof x === 'string'))].slice(0, 20) : [],
    constraints: str(raw.constraints, 1000),
    events: str(raw.events, 1000),
    review: { wentWell: str(review.wentWell, 1500), neglected: str(review.neglected, 1500), change: str(review.change, 1500) },
  };
}

export function cleanMonthPlans(raw: unknown): Record<string, MonthPlan> {
  const out: Record<string, MonthPlan> = {};
  if (!isRecord(raw)) return out;
  for (const [key, value] of Object.entries(raw)) {
    if (!/^\d{4}-\d{2}$/.test(key)) continue;
    const p = sanitiseMonthPlan(value);
    if (p) out[key] = p;
  }
  return out;
}

export function sanitiseWeekPlan(raw: unknown): WeekPlan | null {
  if (!isRecord(raw)) return null;
  return { topThree: cleanStringList(raw.topThree, 3, 160), notes: str(raw.notes, 2000) };
}

export function cleanWeekPlans(raw: unknown): Record<string, WeekPlan> {
  const out: Record<string, WeekPlan> = {};
  if (!isRecord(raw)) return out;
  for (const [key, value] of Object.entries(raw)) {
    if (!DATE_RE.test(key)) continue;
    const p = sanitiseWeekPlan(value);
    if (p) out[key] = p;
  }
  return out;
}

export function cleanShutdowns(raw: unknown): Record<string, DailyShutdown> {
  const out: Record<string, DailyShutdown> = {};
  if (!isRecord(raw)) return out;
  for (const [key, value] of Object.entries(raw)) {
    if (!DATE_RE.test(key) || !isRecord(value)) continue;
    out[key] = {
      completed: str(value.completed, 1500),
      remains: str(value.remains, 1500),
      learned: str(value.learned, 1500),
      tomorrow: str(value.tomorrow, 1500),
      firstPriority: str(value.firstPriority, 200),
      savedAt: typeof value.savedAt === 'string' ? value.savedAt : '',
    };
  }
  return out;
}

export function sanitiseLetter(raw: unknown): FutureLetter | null {
  if (!isRecord(raw)) return null;
  const title = str(raw.title, 120).trim();
  const body = str(raw.body, 12000);
  if (!title && !body.trim()) return null;
  const writtenOn = dateOr(raw.writtenOn) ?? dayKey(new Date());
  const openOn = dateOr(raw.openOn) ?? writtenOn;
  return {
    id: idOr(raw.id, `letter-${writtenOn}`),
    title: title || 'A letter to myself',
    body,
    writtenOn,
    openOn,
    openedOn: dateOr(raw.openedOn),
  };
}

export function cleanLetters(raw: unknown): FutureLetter[] {
  if (!Array.isArray(raw)) return [];
  const out: FutureLetter[] = [];
  const seen = new Set<string>();
  for (const item of raw.slice(0, 60)) {
    const l = sanitiseLetter(item);
    if (l && !seen.has(l.id)) {
      seen.add(l.id);
      out.push(l);
    }
  }
  return out;
}

export function cleanProfile(raw: unknown): GrowthProfile {
  const d = DEFAULT_PROFILE;
  if (!isRecord(raw)) return { ...d };
  const wh = raw.workingHours;
  const ep = raw.energyPattern;
  const ps = raw.planningStyle;
  return {
    workingHours: wh === 'early' || wh === 'standard' || wh === 'late' || wh === 'flexible' ? wh : d.workingHours,
    availableMinutes: Math.min(900, Math.max(30, Math.round(numOr(raw.availableMinutes, d.availableMinutes)))),
    energyPattern: ep === 'morning' || ep === 'afternoon' || ep === 'evening' || ep === 'mixed' ? ep : d.energyPattern,
    planningStyle: ps === 'gentle' || ps === 'balanced' || ps === 'ambitious' ? ps : d.planningStyle,
    weeklyFocusTarget: Math.min(60, Math.max(0, Math.round(numOr(raw.weeklyFocusTarget, d.weeklyFocusTarget)))),
  };
}

/* ------------------------------ life balance ----------------------- */

export interface LifeBalance {
  area: LifeArea;
  gap: number; // target - rating; positive means room to grow
  change: number | null; // rating now minus the oldest snapshot in the history
}

export interface LifeBalanceSummary {
  rows: LifeBalance[];
  balanceScore: number; // 100 = every area rated the same; lower = more uneven
  lowest: LifeArea | null;
  biggestGap: LifeBalance | null;
  average: number;
}

export function lifeBalance(areas: LifeArea[], history: LifeAreaSnapshot[]): LifeBalanceSummary {
  const rows = areas.map((area) => {
    const first = history.find((h) => typeof h.ratings[area.id] === 'number');
    return { area, gap: area.target - area.rating, change: first && typeof first.ratings[area.id] === 'number' ? area.rating - first.ratings[area.id] : null };
  });
  const ratings = areas.map((a) => a.rating);
  const spread = ratings.length > 1 ? Math.max(...ratings) - Math.min(...ratings) : 0;
  const balanceScore = ratings.length > 0 ? Math.round(100 - (spread / 10) * 100) : 0;
  const lowest = areas.length > 0 ? [...areas].sort((a, b) => a.rating - b.rating)[0] : null;
  const biggestGap = rows.length > 0 ? [...rows].sort((a, b) => b.gap - a.gap)[0] : null;
  const average = ratings.length > 0 ? Math.round((ratings.reduce((n, r) => n + r, 0) / ratings.length) * 10) / 10 : 0;
  return { rows, balanceScore, lowest, biggestGap, average };
}

/* ------------------------------ workload --------------------------- */

export type LoadLevel = 'light' | 'balanced' | 'full' | 'overloaded';

export interface DayLoad {
  key: string;
  label: string;
  planned: number; // minutes of open tasks planned for this day
  available: number;
  loadPct: number;
  level: LoadLevel;
  tasks: Task[];
}

export interface WeekWorkload {
  weekStart: string;
  days: DayLoad[];
  plannedTotal: number;
  availableTotal: number;
  loadPct: number;
  level: LoadLevel;
  overloadedDays: string[];
}

export function loadLevel(pct: number): LoadLevel {
  if (pct > 100) return 'overloaded';
  if (pct > 85) return 'full';
  if (pct >= 50) return 'balanced';
  return 'light';
}

export const LOAD_LABELS: Record<LoadLevel, string> = {
  light: 'Light load',
  balanced: 'Comfortable load',
  full: 'Full load',
  overloaded: 'Overloaded',
};

/**
 * Compares open task minutes (by dueDate) with the profile's available minutes per day.
 * Only real task estimates and the user's own available-time setting are used.
 */
export function weekWorkload(state: PlannerState, weekStart: string): WeekWorkload {
  const available = state.profile?.availableMinutes ?? DEFAULT_PROFILE.availableMinutes;
  const days: DayLoad[] = [];
  for (let i = 0; i < 7; i += 1) {
    const key = addDaysKey(weekStart, i);
    const tasks = state.tasks.filter((t) => !t.done && !t.cancelled && t.dueDate === key);
    const planned = tasks.reduce((n, t) => n + (t.minutes || 0), 0);
    const loadPct = available > 0 ? Math.round((planned / available) * 100) : planned > 0 ? 101 : 0;
    const d = parseDayKey(key);
    days.push({ key, label: `${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()]} ${d.getDate()}`, planned, available, loadPct, level: loadLevel(loadPct), tasks });
  }
  const plannedTotal = days.reduce((n, d) => n + d.planned, 0);
  const availableTotal = available * 7;
  const loadPct = availableTotal > 0 ? Math.round((plannedTotal / availableTotal) * 100) : 0;
  return {
    weekStart,
    days,
    plannedTotal,
    availableTotal,
    loadPct,
    level: loadLevel(loadPct),
    overloadedDays: days.filter((d) => d.level === 'overloaded').map((d) => d.key),
  };
}

/* ------------------------------ weekly facts ----------------------- */

export interface WeekFacts {
  weekStart: string;
  prevStart: string;
  prevEnd: string;
  accomplishments: string[];
  unfinished: Task[];
  goals: { goal: Goal; pct: number; health: string }[];
  habitRate: number; // previous week consistency, 0..100
  habitDone: number;
  habitScheduled: number;
  focusMinutes: number;
  focusSessions: number;
  upcoming: { title: string; date: string; kind: 'goal' | 'milestone' }[];
  workload: WeekWorkload;
}

export function weekPlanFacts(state: PlannerState, weekStart: string, today: string): WeekFacts {
  const prevStart = addDaysKey(weekStart, -7);
  const prevEnd = addDaysKey(weekStart, -1);
  const activeHabits = state.habits.filter((h) => !h.archived);
  let habitDone = 0;
  let habitScheduled = 0;
  for (const h of activeHabits) {
    const s = habitRangeStats(h, state.habitLog, prevStart, prevEnd, today);
    habitDone += s.done;
    habitScheduled += s.scheduled;
  }
  const habitRate = habitScheduled > 0 ? Math.round((habitDone / habitScheduled) * 100) : 0;
  const focus = focusRangeTotals(state.focusLog, prevStart, prevEnd);
  const tasksDone = state.tasks.filter((t) => t.done && t.doneDate && t.doneDate >= prevStart && t.doneDate <= prevEnd);
  const milestonesDone = state.goals.flatMap((g) => g.milestones.filter((m) => m.done && m.doneDate && m.doneDate >= prevStart && m.doneDate <= prevEnd));
  const accomplishments: string[] = [];
  if (habitScheduled > 0) accomplishments.push(`${habitDone} of ${habitScheduled} habit check-ins (${habitRate}%)`);
  if (focus.sessions > 0) accomplishments.push(`${focus.sessions} focus ${focus.sessions === 1 ? 'session' : 'sessions'} (${focus.minutes} min)`);
  if (tasksDone.length > 0) accomplishments.push(`${tasksDone.length} ${tasksDone.length === 1 ? 'task' : 'tasks'} finished`);
  if (milestonesDone.length > 0) accomplishments.push(`${milestonesDone.length} goal ${milestonesDone.length === 1 ? 'milestone' : 'milestones'} done`);
  const unfinished = state.tasks.filter((t) => !t.done && !t.cancelled && ((t.dueDate && t.dueDate < weekStart) || (t.dueDate && t.dueDate >= prevStart && t.dueDate <= prevEnd)));
  const goals = state.goals
    .filter((g) => !g.archived)
    .map((goal) => ({ goal, pct: goalPercent(goal, state.habits, state.habitLog, today), health: goalHealth(goal, state.habits, state.habitLog, today).label }));
  const upcoming: WeekFacts['upcoming'] = [];
  const end = addDaysKey(weekStart, 13);
  for (const c of closingGoals(state.goals, state.habits, state.habitLog, today, 14)) {
    if (goalDeadlineKey(c.goal) >= weekStart && goalDeadlineKey(c.goal) <= end) upcoming.push({ title: c.goal.title, date: goalDeadlineKey(c.goal), kind: 'goal' });
  }
  for (const g of state.goals) {
    if (g.archived) continue;
    for (const m of g.milestones) {
      if (!m.done && m.dueDate && m.dueDate >= weekStart && m.dueDate <= end) upcoming.push({ title: `${m.title} (${g.title})`, date: m.dueDate, kind: 'milestone' });
    }
  }
  upcoming.sort((a, b) => a.date.localeCompare(b.date));
  return {
    weekStart,
    prevStart,
    prevEnd,
    accomplishments,
    unfinished,
    goals,
    habitRate,
    habitDone,
    habitScheduled,
    focusMinutes: focus.minutes,
    focusSessions: focus.sessions,
    upcoming,
    workload: weekWorkload(state, weekStart),
  };
}

/* ------------------------------ month / quarter facts -------------- */

export interface MonthTargetResult {
  goal: Goal;
  target: number;
  actual: number | null; // numeric goals only; null when no progress was logged that month
  ok: boolean | null;
  note?: string;
}

export interface MonthFacts {
  key: string;
  startKey: string;
  endKey: string;
  habitRate: number;
  prevHabitRate: number;
  habitDone: number;
  habitScheduled: number;
  focusMinutes: number;
  focusSessions: number;
  targetResults: MonthTargetResult[];
  goalsClosing: Goal[];
  journalEntries: number;
}

export function monthFacts(state: PlannerState, year: number, month: number, today: string): MonthFacts {
  const d = new Date(year, month, 1);
  const startKey = dayKey(d);
  const endKey = dayKey(new Date(year, month + 1, 0));
  const prevStart = dayKey(new Date(year, month - 1, 1));
  const prevEnd = dayKey(new Date(year, month, 0));
  const active = state.habits.filter((h) => !h.archived);
  let done = 0;
  let scheduled = 0;
  let prevDone = 0;
  let prevScheduled = 0;
  for (const h of active) {
    const s = habitRangeStats(h, state.habitLog, startKey, endKey, today);
    done += s.done;
    scheduled += s.scheduled;
    const p = habitRangeStats(h, state.habitLog, prevStart, prevEnd, today);
    prevDone += p.done;
    prevScheduled += p.scheduled;
  }
  const focus = focusRangeTotals(state.focusLog, startKey, endKey < today ? endKey : today);
  const plan = state.monthPlans[`${year}-${String(month + 1).padStart(2, '0')}`];
  const results: MonthTargetResult[] = [];
  for (const t of plan?.targets ?? []) {
    const goal = state.goals.find((g) => g.id === t.goalId);
    if (!goal) continue;
    let actual: number | null = null;
    if (goal.progressMode === 'numeric' && goal.updates) {
      const inMonth = goal.updates.filter((u) => u.date >= startKey && u.date <= endKey);
      if (inMonth.length > 0) {
        const before = [...goal.updates].filter((u) => u.date < startKey).pop();
        const lastIn = inMonth[inMonth.length - 1];
        actual = Math.round((lastIn.value - (before?.value ?? 0)) * 100) / 100;
      }
    }
    results.push({ goal, target: t.targetValue, actual, ok: actual == null ? null : actual >= t.targetValue, note: t.note });
  }
  const goalsClosing = state.goals.filter((g) => !g.archived && goalDeadlineKey(g) >= startKey && goalDeadlineKey(g) <= endKey);
  return {
    key: `${year}-${String(month + 1).padStart(2, '0')}`,
    startKey,
    endKey,
    habitRate: scheduled > 0 ? Math.round((done / scheduled) * 100) : 0,
    prevHabitRate: prevScheduled > 0 ? Math.round((prevDone / prevScheduled) * 100) : 0,
    habitDone: done,
    habitScheduled: scheduled,
    focusMinutes: focus.minutes,
    focusSessions: focus.sessions,
    targetResults: results,
    goalsClosing,
    journalEntries: state.journal.filter((j) => j.date >= startKey && j.date <= endKey).length,
  };
}

export interface QuarterFacts {
  quarter: number;
  startKey: string;
  endKey: string;
  goals: { goal: Goal; pct: number; health: string }[];
  habitRate: number;
  habitScheduled: number;
  focusMinutes: number;
  focusSessions: number;
  journalEntries: number;
}

export function quarterFacts(state: PlannerState, year: number, quarter: number, today: string): QuarterFacts {
  const startMonth = quarter * 3;
  const startKey = dayKey(new Date(year, startMonth, 1));
  const endKey = dayKey(new Date(year, startMonth + 3, 0));
  const active = state.habits.filter((h) => !h.archived);
  let done = 0;
  let scheduled = 0;
  for (const h of active) {
    const s = habitRangeStats(h, state.habitLog, startKey, endKey, today);
    done += s.done;
    scheduled += s.scheduled;
  }
  const focus = focusRangeTotals(state.focusLog, startKey, endKey < today ? endKey : today);
  const goals = state.goals
    .filter((g) => !g.archived && goalDeadlineKey(g) >= startKey && goalDeadlineKey(g) <= endKey)
    .map((goal) => ({ goal, pct: goalPercent(goal, state.habits, state.habitLog, today), health: goalHealth(goal, state.habits, state.habitLog, today).label }));
  return {
    quarter,
    startKey,
    endKey,
    goals,
    habitRate: scheduled > 0 ? Math.round((done / scheduled) * 100) : 0,
    habitScheduled: scheduled,
    focusMinutes: focus.minutes,
    focusSessions: focus.sessions,
    journalEntries: state.journal.filter((j) => j.date >= startKey && j.date <= endKey).length,
  };
}

/* ------------------------------ life timeline ---------------------- */

export type TimelineType = 'goal' | 'milestone' | 'habit' | 'journal' | 'experiment' | 'letter' | 'achievement' | 'vision';

export interface TimelineEvent {
  id: string;
  date: string;
  type: TimelineType;
  title: string;
  detail?: string;
}

const TIMELINE_META: Record<TimelineType, { label: string; color: string }> = {
  goal: { label: 'Goal', color: '#54749b' },
  milestone: { label: 'Milestone', color: '#c97258' },
  habit: { label: 'Habit', color: '#5e8f7a' },
  journal: { label: 'Journal', color: '#8370ad' },
  experiment: { label: 'Experiment', color: '#4a8d8c' },
  letter: { label: 'Letter', color: '#bf6a84' },
  achievement: { label: 'Achievement', color: '#b38a3c' },
  vision: { label: 'Vision', color: '#71858f' },
};

export function timelineMeta(type: TimelineType): { label: string; color: string } {
  return TIMELINE_META[type];
}

/**
 * A personal timeline built only from real records: milestones with a completion date,
 * journal entries, experiments, letters, habits that started and achievements that unlocked.
 * Events without a known date are left out.
 */
export function lifeTimeline(state: PlannerState, today: string): TimelineEvent[] {
  const out: TimelineEvent[] = [];
  for (const g of state.goals) {
    if (g.createdAt) out.push({ id: `g-${g.id}`, date: g.createdAt, type: 'goal', title: `Goal set: ${g.title}` });
    for (const m of g.milestones) {
      if (m.done && m.doneDate) out.push({ id: `m-${g.id}-${m.id}`, date: m.doneDate, type: 'milestone', title: m.title, detail: g.title });
    }
  }
  for (const h of state.habits) {
    if (h.startDate) out.push({ id: `h-${h.id}`, date: h.startDate, type: 'habit', title: `Habit began: ${h.name}` });
  }
  for (const j of state.journal) out.push({ id: `j-${j.id}`, date: j.date, type: 'journal', title: j.title || 'Journal entry', detail: j.template });
  for (const e of state.experiments) out.push({ id: `e-${e.id}`, date: e.startDate, type: 'experiment', title: `Experiment: ${e.name}` });
  for (const l of state.letters) {
    out.push({ id: `l-${l.id}`, date: l.writtenOn, type: 'letter', title: `Letter written: ${l.title}` });
    if (l.openedOn) out.push({ id: `lo-${l.id}`, date: l.openedOn, type: 'letter', title: `Letter opened: ${l.title}` });
  }
  if (Object.keys(state.achievements).length > 0) {
    const defs = computeAchievements(state, today);
    for (const [id, date] of Object.entries(state.achievements)) {
      const def = defs.find((a) => a.id === id);
      out.push({ id: `a-${id}`, date, type: 'achievement', title: `Achievement unlocked: ${def ? def.title : id.replace(/-/g, ' ')}` });
    }
  }
  for (const [year, v] of Object.entries(state.visions)) {
    if (v.updatedAt && v.theme) out.push({ id: `v-${year}`, date: v.updatedAt.slice(0, 10), type: 'vision', title: `Theme for ${year}: ${v.theme}` });
  }
  return out.filter((e) => DATE_RE.test(e.date) && e.date <= today).sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
}

/* ------------------------------ helpers ---------------------------- */

export function weekKey(date: string, weekStart: 1 | 0 = 1): string {
  const key = weekStartKey(date);
  if (weekStart === 1) return key;
  const d = parseDayKey(key);
  // Sunday start: the week starts one day earlier when the date is not Sunday.
  return d.getDay() === 0 ? key : addDaysKey(key, -1);
}

export function monthKey(year: number, month: number): string {
  return `${year}-${String(month + 1).padStart(2, '0')}`;
}

/** Text for a week plan: shows how many days of the week have passed. */
export function weekRangeLabel(weekStart: string, dateFormat: 'dmy' | 'mdy' | 'ymd' = 'dmy'): string {
  return `${formatDateKey(weekStart, dateFormat)} – ${formatDateKey(addDaysKey(weekStart, 6), dateFormat)}`;
}

export function daysBetweenKeys(a: string, b: string): number {
  return diffDays(a, b);
}

export function taskMinutesLeft(tasks: Task[]): number {
  return tasks.filter((t) => !t.done && !t.cancelled).reduce((n, t) => n + t.minutes, 0);
}

export function habitFocusStats(h: Habit, state: PlannerState, startKey: string, endKey: string, today: string) {
  return habitRangeStats(h, state.habitLog, startKey, endKey, today);
}
