export type Category = 'Work' | 'Health' | 'Money' | 'Growth' | 'Home' | 'People' | 'Life';

export type PageKey = 'today' | 'plan' | 'goals' | 'calendar' | 'habits' | 'routines' | 'journal' | 'insights' | 'year' | 'settings';

export interface CategoryMeta {
  color: string;
  blurb: string;
}

export const CATEGORY_META: Record<Category, CategoryMeta> = {
  Work: { color: '#54749b', blurb: 'Craft and career' },
  Health: { color: '#c97258', blurb: 'Body and rest' },
  Money: { color: '#b38a3c', blurb: 'Safety and freedom' },
  Growth: { color: '#8370ad', blurb: 'Learn and make' },
  Home: { color: '#5e8f7a', blurb: 'A warm base' },
  People: { color: '#bf6a84', blurb: 'Love and company' },
  Life: { color: '#71858f', blurb: 'The small things' },
};

export const CATEGORIES: Category[] = ['Work', 'Health', 'Money', 'Growth', 'Home', 'People', 'Life'];

export interface Task {
  id: string;
  title: string;
  area: Category;
  minutes: number;
  done: boolean;
  pinned: boolean;
  note?: string;
  // Version 4 fields. All optional so older saved tasks keep working.
  goalId?: string; // the goal this task moves forward
  dueDate?: string; // YYYY-MM-DD; also says which day the task is planned for
  energy?: 'low' | 'medium' | 'high';
  cancelled?: boolean;
  doneDate?: string; // YYYY-MM-DD when the task was ticked
  movedCount?: number; // how many times the task was moved to another day
}

export interface Block {
  id: string;
  title: string;
  start: number; // minutes from midnight
  duration: number; // minutes
  cat: Category;
  place?: string;
}

export interface Milestone {
  id: string;
  title: string;
  done: boolean;
  // Version 4 fields.
  dueDate?: string; // YYYY-MM-DD target date
  dependsOn?: string; // id of another milestone in the same goal that must be done first
  doneDate?: string; // YYYY-MM-DD when it was ticked
}

export type GoalKind = 'yearly' | 'quarterly' | 'monthly' | 'weekly' | 'long-term' | 'short-term';
export type GoalProgressMode = 'milestones' | 'manual' | 'numeric' | 'habits';

export const GOAL_KINDS: { value: GoalKind; label: string }[] = [
  { value: 'yearly', label: 'Yearly' },
  { value: 'quarterly', label: 'Quarterly' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'weekly', label: 'Weekly objective' },
  { value: 'long-term', label: 'Long-term' },
  { value: 'short-term', label: 'Short-term' },
];

export const GOAL_PROGRESS_MODES: { value: GoalProgressMode; label: string; hint: string }[] = [
  { value: 'milestones', label: 'Completed steps', hint: 'Progress is the share of steps that are done.' },
  { value: 'manual', label: 'Manual slider', hint: 'You move the progress yourself, from 0 to 100.' },
  { value: 'numeric', label: 'Numeric target', hint: 'Progress is the current amount against a target.' },
  { value: 'habits', label: 'Linked habit consistency', hint: 'Progress is the average consistency of habits linked to this goal. It never counts steps too.' },
];

export interface GoalUpdate {
  date: string;
  value: number;
}

export interface Goal {
  id: string;
  title: string;
  why: string;
  category: Category;
  month: number; // 0 = January ... 11 = December 2027
  milestones: Milestone[];
  focus: boolean;
  // Optional fields added in version 3. Missing fields keep the old behaviour (milestones).
  kind?: GoalKind;
  progressMode?: GoalProgressMode;
  manualProgress?: number; // 0..100
  numericTarget?: number;
  numericUnit?: string;
  currentValue?: number;
  deadline?: string; // YYYY-MM-DD; overrides the month field when set
  notes?: string;
  archived?: boolean;
  updates?: GoalUpdate[];
  createdAt?: string;
  // Version 4 fields.
  year?: number; // planner year when no deadline is set
  priority?: GoalPriority;
  difficulty?: number; // 1 (easy) to 5 (very hard)
  effortHours?: number; // expected total effort in hours
  lifeAreaId?: string; // link to a Life Area
  startDate?: string; // YYYY-MM-DD
  paused?: boolean;
  parentId?: string; // parent goal in the year -> quarter -> month -> week hierarchy
  goalType?: 'numeric' | 'milestone' | 'habit' | 'project' | 'manual' | 'maintenance';
  completedAt?: string; // YYYY-MM-DD when the goal first reached 100%
  completionReflection?: string; // short note captured when the goal is completed
}

export type GoalPriority = 'low' | 'medium' | 'high';
export type GoalHealthState = 'completed' | 'paused' | 'overdue' | 'not-started' | 'on-track' | 'needs-attention' | 'at-risk';
export type GoalType = 'numeric' | 'milestone' | 'habit' | 'project' | 'manual' | 'maintenance';

export const GOAL_TYPES: { value: GoalType; label: string; hint: string }[] = [
  { value: 'numeric', label: 'Numeric goal', hint: 'A count against a target. Example: save ₹2,00,000.' },
  { value: 'milestone', label: 'Milestone goal', hint: 'A list of steps that end in a result.' },
  { value: 'habit', label: 'Habit-based goal', hint: 'Progress comes from habits linked to the goal.' },
  { value: 'project', label: 'Project goal', hint: 'Several steps and tasks that form one piece of work.' },
  { value: 'manual', label: 'Manual progress goal', hint: 'You set the progress yourself with a slider.' },
  { value: 'maintenance', label: 'Maintenance goal', hint: 'Keep a good level going. Mark it done when the habit holds.' },
];

/* ------------------------------------------------------------------ */
/* Habits                                                              */
/* ------------------------------------------------------------------ */

export type HabitType = 'binary' | 'number' | 'duration' | 'rating';

export const HABIT_TYPES: { value: HabitType; label: string; hint: string }[] = [
  { value: 'binary', label: 'Yes or no', hint: 'A simple tick. Example: “Meditated”.' },
  { value: 'number', label: 'Number', hint: 'A count with a unit. Example: 20 pages or 2 glasses.' },
  { value: 'duration', label: 'Duration', hint: 'Time spent, in minutes. Example: 20 minutes outside.' },
  { value: 'rating', label: 'Rating 1–5', hint: 'Rate how it felt. Example: sleep quality.' },
];

export type HabitSchedule = 'daily' | 'weekdays' | 'interval';

/** Habit categories. Built-in names use HABIT_CATEGORY_COLORS; custom ones carry their own colour. */
export const HABIT_CATEGORIES = [
  'Health',
  'Fitness',
  'Education',
  'Career',
  'Finance',
  'Personal Growth',
  'Relationships',
  'Mindfulness',
  'Sleep',
  'Home',
] as const;

export const HABIT_CATEGORY_COLORS: Record<string, string> = {
  Health: '#c97258',
  Fitness: '#ad6245',
  Education: '#8370ad',
  Career: '#54749b',
  Finance: '#b38a3c',
  'Personal Growth': '#5e8f7a',
  Relationships: '#bf6a84',
  Mindfulness: '#7f9275',
  Sleep: '#6f7fa8',
  Home: '#8b7b5a',
  // Older area names, kept so migrated habits keep a colour.
  Work: '#54749b',
  Money: '#b38a3c',
  Growth: '#8370ad',
  People: '#bf6a84',
  Life: '#71858f',
};

export const HABIT_PALETTE = [
  '#c97258',
  '#ad6245',
  '#b38a3c',
  '#5e8f7a',
  '#7f9275',
  '#54749b',
  '#8370ad',
  '#bf6a84',
  '#71858f',
  '#6f7fa8',
];

export interface CustomCategory {
  name: string;
  color: string;
}

export interface Habit {
  id: string;
  name: string;
  detail: string;
  /** Category name. Kept as a free string so custom categories can be added. */
  cat: string;
  /** Monday ... Sunday, used when schedule is "weekdays". */
  week: boolean[];
  /** Legacy counter, kept for older saved data. Streaks are now calculated from habitLog. */
  streak: number;
  // Optional fields. Old saved habits may not have them; helpers in habitLogic.ts fill the defaults.
  type?: HabitType;
  target?: number;
  unit?: string;
  minTarget?: number;
  icon?: string;
  time?: string; // preferred time HH:MM, shown as an in-app cue
  schedule?: HabitSchedule;
  intervalDays?: number;
  startDate?: string; // YYYY-MM-DD
  endDate?: string;
  pausedUntil?: string; // YYYY-MM-DD, inclusive
  goalId?: string;
  afterId?: string; // habit stacking: "after this habit"
  notes?: string;
  archived?: boolean;
  createdAt?: string;
  /** Missed scheduled days in a row that the streak forgives. 0 = none, 1 = one (default), up to 3. */
  graceDays?: number;
  /** Optional stretch target above the full target. Tracked as a fact; it never changes the target. */
  stretchTarget?: number;
  /** Perceived difficulty from 1 (easy) to 5 (very hard). */
  difficulty?: number;
}

export interface HabitLogEntry {
  /** binary: 0/1 · rating: 1..5 · number/duration: amount */
  value: number;
  /** A planned rest or skip. It is not counted as a miss. */
  skipped?: boolean;
}

/** date key (YYYY-MM-DD) -> habit id -> entry */
export type HabitLog = Record<string, Record<string, HabitLogEntry>>;

export type EntryKind = 'event' | 'bill' | 'birthday';

export const ENTRY_KINDS: EntryKind[] = ['event', 'bill', 'birthday'];

export const ENTRY_KIND_META: Record<EntryKind, { label: string; plural: string; color: string }> = {
  event: { label: 'Event', plural: 'events', color: '#4a7d8c' },
  bill: { label: 'Bill', plural: 'bills', color: '#b38a3c' },
  birthday: { label: 'Birthday', plural: 'birthdays', color: '#bf6a84' },
};

export interface CalendarEntry {
  id: string;
  title: string;
  kind: EntryKind;
  date: string; // YYYY-MM-DD
  time?: string; // HH:MM, events only
  amount?: number; // bills only
  paid?: boolean; // bills only
}

export interface FocusDay {
  minutes: number;
  sessions: number;
}

export interface YearReflection {
  achievements: string;
  lesson: string;
  highlight: string;
  nextYear: string;
}

/* ------------------------------------------------------------------ */
/* Routines                                                            */
/* ------------------------------------------------------------------ */

export interface RoutineStep {
  id: string;
  title: string;
  /** Optional link to a habit. The step shows the habit; it never ticks the habit for you. */
  habitId?: string;
  minutes?: number;
}

export interface Routine {
  id: string;
  name: string;
  description: string;
  icon: string;
  color: string;
  /** Monday ... Sunday */
  days: boolean[];
  time?: string; // HH:MM preferred start time
  duration?: number; // estimated minutes
  steps: RoutineStep[];
  notes?: string;
  archived?: boolean;
  createdAt?: string;
}

/** One routine on one local day. */
export interface RoutineRun {
  done: string[]; // step ids
  skipped: string[]; // step ids
  startedAt?: number; // ms timestamp when the current running part began
  elapsedMs?: number; // time banked before the current running part
  completedAt?: number; // ms timestamp
}

/** date key -> routine id -> run */
export type RoutineLog = Record<string, Record<string, RoutineRun>>;

/* ------------------------------------------------------------------ */
/* Journal                                                             */
/* ------------------------------------------------------------------ */

export interface JournalEntry {
  id: string;
  date: string; // YYYY-MM-DD
  template: string; // template id
  title: string;
  body: string;
  mood?: number; // 1..5
  energy?: number; // 1..5
  stress?: number; // 1..5
  gratitude?: string;
  wins?: string;
  challenges?: string;
  lessons?: string;
  tomorrow?: string;
  tags?: string[];
  createdAt: string; // ISO timestamp
  updatedAt: string; // ISO timestamp
}

/* ------------------------------------------------------------------ */
/* Habit experiments                                                   */
/* ------------------------------------------------------------------ */

export interface ExperimentObservation {
  date: string;
  note: string;
  mood?: number;
}

export interface Experiment {
  id: string;
  name: string;
  hypothesis: string;
  startDate: string;
  endDate: string;
  baselineDays: number;
  habitIds: string[];
  observations: ExperimentObservation[];
  conclusion?: string;
  createdAt?: string;
}

/* ------------------------------------------------------------------ */
/* Settings                                                            */
/* ------------------------------------------------------------------ */

export interface ReminderSettings {
  enabled: boolean;
  habits: boolean;
  routines: boolean;
  goals: boolean;
  dailyReview: boolean;
  weeklyReview: boolean;
  quietStart: string; // HH:MM
  quietEnd: string; // HH:MM
}

export type AccentKey = 'teal' | 'cyan' | 'violet' | 'mint' | 'amber';
export type DashboardLayout = 'balanced' | 'execution';

export const ACCENT_OPTIONS: { value: AccentKey; label: string }[] = [
  { value: 'teal', label: 'Deep teal' },
  { value: 'cyan', label: 'Electric cyan' },
  { value: 'violet', label: 'Violet' },
  { value: 'mint', label: 'Mint' },
  { value: 'amber', label: 'Warm amber' },
];

export interface PlannerSettings {
  themeMode: 'light' | 'dark' | 'system';
  weekStart: number; // 1 = Monday, 0 = Sunday
  timeFormat: '24h' | '12h';
  dateFormat: 'dmy' | 'mdy' | 'ymd';
  calendarShow: { habits: boolean; routines: boolean; goals: boolean };
  reminders: ReminderSettings;
  // Version 4 fields.
  planYear?: number; // the year shown on the Plan page and used for new goals
  accent?: AccentKey;
  reducedMotion?: boolean;
  dashboardLayout?: DashboardLayout;
}

/* ------------------------------------------------------------------ */
/* Annual execution system (version 4)                                 */
/* ------------------------------------------------------------------ */

export interface YearVision {
  year: number;
  theme: string; // annual theme or word
  statement: string; // vision statement
  priorities: string[]; // top five annual priorities
  milestones: { id: string; title: string; date?: string; done?: boolean }[];
  stopDoing: string;
  learning: string;
  experiences: string;
  successDefinition: string; // what a good end to the year looks like
  reflection: string; // written at the end of the year
  updatedAt?: string;
}

export interface LifeArea {
  id: string;
  name: string;
  color: string;
  rating: number; // current satisfaction, 0..10
  target: number; // where the user wants it, 0..10
  note?: string;
}

export interface LifeAreaSnapshot {
  date: string; // YYYY-MM-DD
  ratings: Record<string, number>;
}

export interface QuarterPlan {
  quarter: number; // 0..3
  priorities: string[]; // three major priorities
  habitIds: string[]; // habits in focus
  expectedHours?: number;
  review: { wentWell: string; lessons: string; change: string };
}

export interface MonthTarget {
  goalId: string;
  targetValue: number; // numeric target for the month (measured in the goal unit)
  note?: string;
}

export interface MonthPlan {
  priorities: string[];
  targets: MonthTarget[];
  habitIds: string[];
  constraints: string;
  events: string;
  review: { wentWell: string; neglected: string; change: string };
}

export interface WeekPlan {
  topThree: string[];
  notes: string;
}

export interface DailyShutdown {
  completed: string;
  remains: string;
  learned: string;
  tomorrow: string;
  firstPriority: string;
  savedAt: string;
}

export interface FutureLetter {
  id: string;
  title: string;
  body: string;
  writtenOn: string; // YYYY-MM-DD
  openOn: string; // YYYY-MM-DD; the letter stays closed until this day
  openedOn?: string; // YYYY-MM-DD when the user opened it
}

export interface GrowthProfile {
  workingHours: 'early' | 'standard' | 'late' | 'flexible';
  availableMinutes: number; // free minutes for planned work on a normal day
  energyPattern: 'morning' | 'afternoon' | 'evening' | 'mixed';
  planningStyle: 'gentle' | 'balanced' | 'ambitious';
  weeklyFocusTarget: number; // planned focus sessions per week
}

/** A completed routine or habit session used for the daily/weekly review. */
export interface PlannerState {
  version: number;
  theme: 'light' | 'dark';
  intention: string;
  note: string;
  water: number;
  steps: number;
  mood: number; // today, 0 = not set, 1..5
  moodPast: number[]; // last six days, oldest first
  focusMinutes: number; // today
  focusSessions: number; // today
  focusPast: number[]; // last six days, oldest first
  focusLog: Record<string, FocusDay>;
  tasks: Task[];
  blocks: Block[];
  goals: Goal[];
  habits: Habit[];
  habitLog: HabitLog;
  entries: CalendarEntry[];
  categories: CustomCategory[];
  reflections: Record<string, YearReflection>;
  routines: Routine[];
  routineLog: RoutineLog;
  journal: JournalEntry[];
  experiments: Experiment[];
  settings: PlannerSettings;
  /** achievement id -> date key when it first unlocked. */
  achievements: Record<string, string>;
  // Version 4: annual execution system, consistency and reflection.
  visions: Record<string, YearVision>; // key: year
  lifeAreas: LifeArea[];
  lifeHistory: LifeAreaSnapshot[];
  quarterPlans: Record<string, QuarterPlan[]>; // key: year
  monthPlans: Record<string, MonthPlan>; // key: YYYY-MM
  weekPlans: Record<string, WeekPlan>; // key: week start YYYY-MM-DD
  shutdowns: Record<string, DailyShutdown>; // key: YYYY-MM-DD
  letters: FutureLetter[];
  profile: GrowthProfile;
}
