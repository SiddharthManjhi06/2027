import type { CalendarEntry, FocusDay, Goal, Habit, HabitLog, JournalEntry, PlannerSettings, PlannerState, Routine, Task, Block } from './types';
import { dayKey, pad2 } from './utils';
import { addDaysKey, habitTarget, isScheduledOn } from './habitLogic';
import { DEFAULT_PROFILE, defaultLifeAreas } from './planLogic';

const blocks: Block[] = [
  { id: 'b1', title: 'Sunrise walk', start: 7 * 60, duration: 45, cat: 'Health', place: 'Riverside loop' },
  { id: 'b2', title: 'Slow start', start: 8 * 60, duration: 30, cat: 'Home' },
  { id: 'b3', title: 'Deep work: January letter', start: 9 * 60 + 15, duration: 100, cat: 'Work', place: 'Focus' },
  { id: 'b4', title: 'Inbox, gently', start: 11 * 60 + 15, duration: 30, cat: 'Work' },
  { id: 'b5', title: 'Lunch away from the screen', start: 12 * 60 + 45, duration: 45, cat: 'Life' },
  { id: 'b6', title: 'Plan the week ahead', start: 14 * 60 + 30, duration: 60, cat: 'Work' },
  { id: 'b7', title: 'Strength session', start: 16 * 60 + 30, duration: 45, cat: 'Health', place: 'Gym' },
  { id: 'b8', title: 'Cook something new', start: 18 * 60 + 30, duration: 60, cat: 'Home' },
  { id: 'b9', title: 'Read & wind down', start: 21 * 60, duration: 45, cat: 'Growth' },
];

const tasks: Task[] = [
  {
    id: 't1',
    title: 'Draft the January letter',
    area: 'Work',
    minutes: 45,
    done: false,
    pinned: true,
    note: 'Open with the thank-you. Keep it to one page.',
  },
  { id: 't2', title: 'Book a dentist visit for January', area: 'Health', minutes: 10, done: false, pinned: true },
  { id: 't3', title: 'Move a little into the safety fund', area: 'Money', minutes: 15, done: false, pinned: true },
  { id: 't4', title: 'Walk 4,000 steps after lunch', area: 'Health', minutes: 20, done: false, pinned: false },
  { id: 't5', title: 'Reply to Meera about the weekend', area: 'People', minutes: 10, done: false, pinned: false },
  { id: 't6', title: 'Pick up the dry cleaning', area: 'Home', minutes: 10, done: false, pinned: false },
  { id: 't7', title: 'Morning pages', area: 'Growth', minutes: 15, done: true, pinned: false },
];

const goals: Goal[] = [
  {
    id: 'g1',
    title: 'Run a half marathon',
    why: 'To feel strong and steady in my body all year.',
    category: 'Health',
    month: 9,
    focus: true,
    lifeAreaId: 'area-2',
    milestones: [
      { id: 'g1m1', title: 'Run 5k without stopping', done: true },
      { id: 'g1m2', title: 'Run 10k', done: true },
      { id: 'g1m3', title: 'Sign up for a race', done: false },
      { id: 'g1m4', title: 'Long run of 16k', done: false },
      { id: 'g1m5', title: 'Race day', done: false },
    ],
  },
  {
    id: 'g2',
    title: 'Build a six-month safety fund',
    why: 'So one hard month never becomes a hard year.',
    category: 'Money',
    month: 11,
    focus: true,
    lifeAreaId: 'area-5',
    milestones: [
      { id: 'g2m1', title: 'Open a separate savings account', done: true },
      { id: 'g2m2', title: 'Save one month of expenses', done: true },
      { id: 'g2m3', title: 'Save three months of expenses', done: false },
      { id: 'g2m4', title: 'Save six months of expenses', done: false },
    ],
  },
  {
    id: 'g3',
    title: 'Write twelve letters',
    why: 'Small essays that make my thinking clearer.',
    category: 'Growth',
    month: 10,
    focus: true,
    lifeAreaId: 'area-4',
    milestones: [
      { id: 'g3m1', title: 'List twelve ideas', done: true },
      { id: 'g3m2', title: 'Finish three letters', done: false },
      { id: 'g3m3', title: 'Finish six letters', done: false },
      { id: 'g3m4', title: 'Finish nine letters', done: false },
      { id: 'g3m5', title: 'Publish all twelve', done: false },
    ],
  },
  {
    id: 'g4',
    title: 'Read 24 books',
    why: 'For a quieter mind and a wider world.',
    category: 'Growth',
    month: 11,
    focus: false,
    lifeAreaId: 'area-4',
    milestones: [
      { id: 'g4m1', title: 'Finish four books', done: true },
      { id: 'g4m2', title: 'Finish ten books', done: false },
      { id: 'g4m3', title: 'Finish eighteen books', done: false },
      { id: 'g4m4', title: 'Finish twenty-four books', done: false },
    ],
  },
  {
    id: 'g5',
    title: 'Call family every Sunday',
    why: 'Presence is the gift I keep forgetting to give.',
    category: 'People',
    month: 11,
    focus: false,
    lifeAreaId: 'area-6',
    milestones: [
      { id: 'g5m1', title: 'Set a weekly reminder', done: true },
      { id: 'g5m2', title: 'Make twelve calls', done: false },
      { id: 'g5m3', title: 'Make thirty-six calls', done: false },
      { id: 'g5m4', title: 'Make fifty-two calls', done: false },
    ],
  },
  {
    id: 'g6',
    title: 'Learn to cook twelve new meals',
    why: 'A full table makes the house feel warm.',
    category: 'Home',
    month: 7,
    focus: false,
    lifeAreaId: 'area-8',
    milestones: [
      { id: 'g6m1', title: 'Pick twelve recipes', done: true },
      { id: 'g6m2', title: 'Cook four new meals', done: false },
      { id: 'g6m3', title: 'Cook eight new meals', done: false },
      { id: 'g6m4', title: 'Cook all twelve', done: false },
    ],
  },
];

const ALL_DAYS = [true, true, true, true, true, true, true];

function seedHabits(today: Date): Habit[] {
  const todayK = dayKey(today);
  const created = addDaysKey(todayK, -83);
  const later = addDaysKey(todayK, -20);
  return [
    {
      id: 'h1',
      name: 'Sunrise walk',
      detail: '20 minutes outside, before the day starts',
      cat: 'Health',
      week: [true, true, true, true, true, true, false],
      streak: 0,
      type: 'duration',
      target: 20,
      unit: 'min',
      minTarget: 10,
      icon: 'sun',
      time: '06:45',
      schedule: 'weekdays',
      startDate: created,
      goalId: 'g1',
      afterId: 'h2',
      createdAt: created,
    },
    {
      id: 'h2',
      name: 'Water first',
      detail: 'Two glasses before coffee',
      cat: 'Health',
      week: [...ALL_DAYS],
      streak: 0,
      type: 'number',
      target: 2,
      unit: 'glasses',
      minTarget: 1,
      icon: 'drop',
      time: '06:30',
      schedule: 'daily',
      startDate: created,
      createdAt: created,
    },
    {
      id: 'h3',
      name: 'Read 20 pages',
      detail: 'Paper book, before any screen',
      cat: 'Personal Growth',
      week: [...ALL_DAYS],
      streak: 0,
      type: 'number',
      target: 20,
      unit: 'pages',
      minTarget: 2,
      icon: 'book',
      time: '21:30',
      schedule: 'daily',
      startDate: created,
      goalId: 'g4',
      createdAt: created,
    },
    {
      id: 'h4',
      name: 'Three lines',
      detail: 'In the evening journal',
      cat: 'Mindfulness',
      week: [...ALL_DAYS],
      streak: 0,
      type: 'binary',
      icon: 'pen',
      time: '22:15',
      schedule: 'daily',
      startDate: created,
      goalId: 'g3',
      afterId: 'h3',
      createdAt: created,
    },
    {
      id: 'h5',
      name: 'Lights out by 11',
      detail: 'Phone sleeps in the kitchen',
      cat: 'Sleep',
      week: [...ALL_DAYS],
      streak: 0,
      type: 'binary',
      icon: 'bed',
      time: '23:00',
      schedule: 'daily',
      startDate: created,
      createdAt: created,
    },
    {
      id: 'h6',
      name: 'Call one person',
      detail: 'A real conversation, not a text',
      cat: 'Relationships',
      week: [false, false, true, false, true, true, false],
      streak: 0,
      type: 'binary',
      icon: 'phone',
      time: '19:00',
      schedule: 'weekdays',
      startDate: created,
      goalId: 'g5',
      createdAt: created,
    },
    {
      id: 'h7',
      name: 'Strength session',
      detail: 'Thirty minutes, any pace',
      cat: 'Fitness',
      week: [true, false, true, false, true, false, false],
      streak: 0,
      type: 'duration',
      target: 30,
      unit: 'min',
      minTarget: 15,
      icon: 'activity',
      time: '17:30',
      schedule: 'weekdays',
      startDate: created,
      goalId: 'g1',
      createdAt: created,
    },
    {
      id: 'h8',
      name: 'No phone after waking',
      detail: 'The first hour belongs to you',
      cat: 'Mindfulness',
      week: [...ALL_DAYS],
      streak: 0,
      type: 'binary',
      icon: 'phone',
      time: '08:00',
      schedule: 'daily',
      startDate: later,
      createdAt: later,
    },
  ];
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Sample history for the sample planner only: the 12 weeks before today, never today itself
 * (today starts open for the user). Reset in the sidebar returns to this sample planner.
 */
function seedHabitLog(habits: Habit[], today: Date): HabitLog {
  const todayK = dayKey(today);
  const rand = mulberry32(20270101);
  const log: HabitLog = {};
  const set = (key: string, id: string, value: number) => {
    if (!log[key]) log[key] = {};
    log[key][id] = { value };
  };
  const flavour: Record<string, { p: number; values?: number[] }> = {
    h1: { p: 0.8 },
    h2: { p: 0.92 },
    h3: { p: 0.72, values: [2, 4, 8, 12, 16, 20, 20, 24] },
    h4: { p: 0.86 },
    h5: { p: 0.78 },
    h6: { p: 0.9 },
    h7: { p: 0.74 },
    h8: { p: 0.68 },
  };
  const first = addDaysKey(todayK, -84);
  for (const h of habits) {
    const f = flavour[h.id] ?? { p: 0.8 };
    for (let i = 0; i < 84; i += 1) {
      const key = addDaysKey(first, i);
      if (key >= todayK) break;
      if (!isScheduledOn(h, key)) continue;
      if (rand() > f.p) continue;
      let value = habitTarget(h);
      if (f.values) value = f.values[Math.floor(rand() * f.values.length)];
      set(key, h.id, value);
    }
  }
  // Clear streaks that end yesterday, so the sample dashboard has something true to show.
  const streaks: Record<string, number> = { h2: 10, h4: 6, h1: 4, h3: 2 };
  for (const [id, days] of Object.entries(streaks)) {
    const h = habits.find((x) => x.id === id);
    if (!h) continue;
    let need = days;
    for (let back = 1; back <= 40 && need > 0; back += 1) {
      const key = addDaysKey(todayK, -back);
      if (!isScheduledOn(h, key)) continue;
      set(key, h.id, habitTarget(h));
      need -= 1;
    }
  }
  return log;
}

function seedFocusLog(today: Date, focusPast: number[], todayMinutes: number, todaySessions: number): Record<string, FocusDay> {
  const todayK = dayKey(today);
  const log: Record<string, FocusDay> = {};
  focusPast.forEach((minutes, i) => {
    const key = addDaysKey(todayK, -(6 - i));
    log[key] = { minutes, sessions: Math.max(1, Math.round(minutes / 25)) };
  });
  log[todayK] = { minutes: todayMinutes, sessions: todaySessions };
  return log;
}

function calendarFor2027(): CalendarEntry[] {
  const entries: CalendarEntry[] = [];

  // Events through the year, tied to the twelve-month plans.
  const events: { id: string; title: string; date: string; time?: string }[] = [
    { id: 'e1', title: 'New Year walk at dawn', date: '2027-01-01', time: '07:00' },
    { id: 'e2', title: 'Read the vision letter aloud', date: '2027-01-03', time: '10:00' },
    { id: 'e3', title: 'Dentist visit', date: '2027-01-19', time: '11:30' },
    { id: 'e4', title: "Meera's housewarming", date: '2027-02-20', time: '18:30' },
    { id: 'e5', title: 'Half marathon: early registration', date: '2027-03-01', time: '09:00' },
    { id: 'e6', title: 'Hills trip: train out', date: '2027-06-12', time: '08:00' },
    { id: 'e7', title: 'Hills trip: train home', date: '2027-06-16', time: '17:30' },
    { id: 'e8', title: 'Six-month fund check-in', date: '2027-07-03', time: '11:00' },
    { id: 'e9', title: 'City half marathon', date: '2027-10-10', time: '07:00' },
    { id: 'e10', title: 'Twelve letters: read one aloud', date: '2027-12-30', time: '19:00' },
    { id: 'e11', title: 'Quiet morning: year-end review', date: '2027-12-31', time: '09:00' },
  ];
  for (const e of events) entries.push({ ...e, kind: 'event' });

  // Monthly bills for 2027. Electricity moves a little with the season.
  const monthly: { day: number; title: string; amount: number }[] = [
    { day: 1, title: 'Home rent', amount: 18500 },
    { day: 7, title: 'Internet', amount: 799 },
    { day: 12, title: 'Electricity', amount: 1450 },
    { day: 18, title: 'Phone plan', amount: 399 },
    { day: 24, title: 'Music subscription', amount: 149 },
  ];
  const seasonal = [0, 60, -40, 90, -30, 50, 120, 30, -60, 80, 40, -20];
  for (let m = 0; m < 12; m += 1) {
    for (const b of monthly) {
      entries.push({
        id: `bill-${m + 1}-${b.day}`,
        title: b.title,
        kind: 'bill',
        date: `2027-${pad2(m + 1)}-${pad2(b.day)}`,
        amount: b.title === 'Electricity' ? b.amount + seasonal[m] : b.amount,
        paid: false,
      });
    }
  }
  entries.push({
    id: 'bill-insurance',
    title: 'Term insurance premium',
    kind: 'bill',
    date: '2027-03-15',
    amount: 12400,
    paid: false,
  });
  entries.push({
    id: 'bill-checkup',
    title: 'Annual health check-up',
    kind: 'bill',
    date: '2027-09-08',
    amount: 2400,
    paid: false,
  });

  // Birthdays to remember.
  const birthdays: { id: string; title: string; date: string }[] = [
    { id: 'b1', title: "Amma's birthday", date: '2027-02-18' },
    { id: 'b2', title: "Ananya's birthday", date: '2027-03-22' },
    { id: 'b3', title: "Meera's birthday", date: '2027-05-09' },
    { id: 'b4', title: "Rohan's birthday", date: '2027-08-24' },
    { id: 'b5', title: "Dev's birthday", date: '2027-09-14' },
    { id: 'b6', title: "Papa's birthday", date: '2027-11-02' },
  ];
  for (const b of birthdays) entries.push({ ...b, kind: 'birthday' });

  return entries;
}

function seedRoutines(todayK: string): Routine[] {
  return [
    {
      id: 'r-morning',
      name: 'Slow morning',
      description: 'Wake the body, water first, then one clear intention.',
      icon: 'sun',
      color: '#c97258',
      days: [true, true, true, true, true, true, true],
      time: '06:30',
      duration: 25,
      steps: [
        { id: 'rs-water', title: 'Water first', habitId: 'h2', minutes: 2 },
        { id: 'rs-stretch', title: 'Stretch and breathe', minutes: 8 },
        { id: 'rs-intention', title: 'Read today’s intention', minutes: 5 },
      ],
      createdAt: todayK,
    },
    {
      id: 'r-evening',
      name: 'Quiet evening',
      description: 'Put the screens away and close the day gently.',
      icon: 'moon',
      color: '#54749b',
      days: [true, true, true, true, true, true, true],
      time: '21:30',
      duration: 40,
      steps: [
        { id: 'rs-read', title: 'Read 20 pages', habitId: 'h3', minutes: 25 },
        { id: 'rs-lines', title: 'Three lines in the journal', habitId: 'h4', minutes: 10 },
        { id: 'rs-lights', title: 'Lights out by 11', habitId: 'h5', minutes: 5 },
      ],
      createdAt: todayK,
    },
  ];
}

function seedJournal(today: Date): JournalEntry[] {
  const key = (offset: number) => dayKey(new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset));
  const stamp = (offset: number) => new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset, 21, 40).toISOString();
  return [
    {
      id: 'j-seed-1',
      date: key(-1),
      template: 'daily',
      title: 'A quiet, steady day',
      body: 'The morning walk was cold and clear. I kept the phone in the other room until breakfast, and the day felt slower for it.',
      mood: 4,
      energy: 3,
      stress: 2,
      wins: 'Finished the first draft before lunch.',
      challenges: 'The afternoon inbox pulled me away for an hour.',
      lessons: 'Start the hard thing before opening messages.',
      tomorrow: 'One deep block at 9:15, then a walk.',
      tags: ['calm'],
      createdAt: stamp(-1),
      updatedAt: stamp(-1),
    },
    {
      id: 'j-seed-2',
      date: key(-2),
      template: 'gratitude',
      title: 'Three good things',
      body: 'Tea on the balcony before anyone was awake. A long call with Amma. The rain in the evening.',
      mood: 4,
      energy: 4,
      stress: 1,
      gratitude: 'Time to sit still. Family. Weather that makes the city quiet.',
      tags: [],
      createdAt: stamp(-2),
      updatedAt: stamp(-2),
    },
  ];
}

function seedSettings(): PlannerSettings {
  return {
    themeMode: 'light',
    weekStart: 1,
    timeFormat: '24h',
    dateFormat: 'dmy',
    calendarShow: { habits: false, routines: true, goals: true },
    reminders: {
      enabled: false,
      habits: true,
      routines: true,
      goals: true,
      dailyReview: true,
      weeklyReview: true,
      quietStart: '22:00',
      quietEnd: '07:00',
    },
    planYear: 2027,
    accent: 'teal',
    reducedMotion: false,
    dashboardLayout: 'balanced',
  };
}

function seedVision(todayK: string) {
  return {
    year: 2027,
    theme: 'Steady light',
    statement: 'A year of quiet consistency: a strong body, calm money, clear writing, and time with the people who matter.',
    priorities: ['Move my body four times a week', 'Build a six-month safety fund', 'Write twelve letters', 'Read twenty-four books', 'Call family every Sunday'],
    milestones: [
      { id: 'vm-1', title: 'City half marathon finished', date: '2027-10-10', done: false },
      { id: 'vm-2', title: 'Safety fund reaches six months', date: '2027-11-30', done: false },
      { id: 'vm-3', title: 'Twelve letters published', date: '2027-12-20', done: false },
    ],
    stopDoing: 'Opening messages before the first deep block. Saying yes to every evening plan.',
    learning: 'How to keep a routine on busy weeks, and how to write a clear short essay.',
    experiences: 'The hills trip in June. One long run with friends. A slow Sunday each month.',
    successDefinition: 'A finished race, a steadier bank balance, twelve letters, and a body and mind that feel strong.',
    reflection: '',
    updatedAt: todayK,
  };
}

function seedLifeAreas() {
  const ratings: Record<string, number> = { 'area-1': 7, 'area-2': 6, 'area-3': 7, 'area-4': 6, 'area-5': 5, 'area-6': 7, 'area-7': 6, 'area-8': 5 };
  const targets: Record<string, number> = { 'area-1': 8, 'area-2': 8, 'area-3': 8, 'area-4': 8, 'area-5': 8, 'area-6': 8, 'area-7': 8, 'area-8': 7 };
  return defaultLifeAreas().map((a) => ({ ...a, rating: ratings[a.id] ?? a.rating, target: targets[a.id] ?? a.target }));
}

export function makeSeed(): PlannerState {
  const today = new Date();
  const todayK = dayKey(today);
  const focusPast = [110, 95, 130, 70, 125, 60];
  const habits = seedHabits(today);
  const lifeAreas = seedLifeAreas();
  const ratings = Object.fromEntries(lifeAreas.map((a) => [a.id, a.rating]));
  const olderRatings = Object.fromEntries(lifeAreas.map((a) => [a.id, Math.max(1, a.rating - (a.id === 'area-5' || a.id === 'area-8' ? 2 : 1))]));
  return {
    version: 4,
    theme: 'light',
    intention: 'Move slowly, and finish one thing properly.',
    note: 'The January letter matters more than the inbox today. Take the walk before the first coffee.',
    water: 3,
    steps: 4280,
    mood: 0,
    moodPast: [4, 3, 4, 5, 3, 4],
    focusMinutes: 50,
    focusSessions: 2,
    focusPast,
    focusLog: seedFocusLog(today, focusPast, 50, 2),
    tasks,
    blocks,
    goals,
    habits,
    habitLog: seedHabitLog(habits, today),
    entries: calendarFor2027(),
    categories: [],
    reflections: {},
    routines: seedRoutines(todayK),
    routineLog: {},
    journal: seedJournal(today),
    experiments: [],
    settings: seedSettings(),
    achievements: {},
    visions: { '2027': seedVision(todayK) },
    lifeAreas,
    lifeHistory: [
      { date: addDaysKey(todayK, -90), ratings: olderRatings },
      { date: todayK, ratings },
    ],
    quarterPlans: {
      '2027': [
        {
          quarter: 0,
          priorities: ['Build a sustainable exercise rhythm', 'Open the safety fund and save one month', 'Write three letters'],
          habitIds: ['h1', 'h3', 'h7'],
          expectedHours: 120,
          review: { wentWell: '', lessons: '', change: '' },
        },
        { quarter: 1, priorities: ['', '', ''], habitIds: [], review: { wentWell: '', lessons: '', change: '' } },
        { quarter: 2, priorities: ['', '', ''], habitIds: [], review: { wentWell: '', lessons: '', change: '' } },
        { quarter: 3, priorities: ['', '', ''], habitIds: [], review: { wentWell: '', lessons: '', change: '' } },
      ],
    },
    monthPlans: {
      '2027-01': {
        priorities: ['Run three times a week', 'Finish two books', 'Draft the January letter'],
        targets: [{ goalId: 'g4', targetValue: 2, note: 'Two books in January' }],
        habitIds: ['h1', 'h3', 'h7'],
        constraints: 'A cold month and a busy start at work. Keep evenings light on weekdays.',
        events: 'Dentist visit on 19 January. New Year walk on 1 January.',
        review: { wentWell: '', neglected: '', change: '' },
      },
    },
    weekPlans: {},
    shutdowns: {},
    letters: [
      {
        id: 'letter-seed-1',
        title: 'To myself at the end of 2027',
        body: 'If you are reading this, the year is almost over. I hope the mornings were calm and the body felt strong. Remember the walk on the first cold day, and that small things done often were enough.',
        writtenOn: todayK,
        openOn: '2027-12-31',
      },
    ],
    profile: { ...DEFAULT_PROFILE },
  };
}
