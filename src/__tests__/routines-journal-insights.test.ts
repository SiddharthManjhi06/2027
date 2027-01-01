import { describe, expect, it } from 'vitest';
import {
  completeRoutine,
  isRoutineOn,
  pauseRoutine,
  routineIsRunning,
  routineProgress,
  routineStats,
  routinesOn,
  runElapsedMs,
  sanitiseRoutine,
  startRoutine,
  toggleRoutineStep,
  skipRoutineStep,
} from '../routineLogic';
import type { Routine } from '../types';
import { entryHasContent, filterJournal, newJournalEntry, sanitiseJournalEntry, weeklyReviewDraft } from '../journalLogic';
import { buildInsightList, buildOverview, habitPerformance, moodTrend, resolvePeriod } from '../insightsLogic';
import { compareExperiment } from '../experimentLogic';
import { dueReminders, inQuietHours } from '../reminders';
import { habit, doneLog, days, emptyState } from './helpers';

const routine: Routine = {
  id: 'r1',
  name: 'Slow morning',
  description: '',
  icon: 'sun',
  color: '#c97258',
  days: [true, true, true, true, true, true, true],
  steps: [
    { id: 's1', title: 'Water', habitId: 'h1' },
    { id: 's2', title: 'Stretch', minutes: 5 },
  ],
  createdAt: '2027-01-01',
};

describe('routines', () => {
  it('sanitises routines, defaults days and drops broken steps', () => {
    const r = sanitiseRoutine({ id: 'r1', name: 'Morning', days: [], steps: [{ id: 's1', title: 'One', minutes: 5000 }, { title: 'no id' }] });
    expect(r).not.toBeNull();
    expect(r!.days).toEqual([true, true, true, true, true, true, true]);
    expect(r!.steps).toEqual([{ id: 's1', title: 'One', minutes: 600 }]);
    expect(sanitiseRoutine({ id: 'r', name: '' })).toBeNull();
  });

  it('does not tick a linked habit and never records duplicate completions', () => {
    // The routine helper only changes the routine log; the habit log is untouched.
    const log = toggleRoutineStep({}, '2027-01-05', routine, 's1', 1000);
    expect(log['2027-01-05'].r1.done).toEqual(['s1']);
    const undone = toggleRoutineStep(log, '2027-01-05', routine, 's1', 2000);
    expect(undone['2027-01-05'].r1.done).toEqual([]);
    const back = toggleRoutineStep(undone, '2027-01-05', routine, 's1', 2500);
    const done = toggleRoutineStep(back, '2027-01-05', routine, 's2', 3000);
    expect(done['2027-01-05'].r1.completedAt).toBe(3000);
    // Toggling after completion clears it, so one run has exactly one completion timestamp.
    const reopened = toggleRoutineStep(done, '2027-01-05', routine, 's2', 4000);
    expect(reopened['2027-01-05'].r1.completedAt).toBeUndefined();
  });

  it('skips a step and auto-completes when every step is handled', () => {
    let log = toggleRoutineStep({}, '2027-01-05', routine, 's1', 1000);
    log = skipRoutineStep(log, '2027-01-05', routine, 's2', 1500);
    expect(log['2027-01-05'].r1.skipped).toEqual(['s2']);
    expect(log['2027-01-05'].r1.completedAt).toBe(1500);
    const p = routineProgress(routine, log['2027-01-05'].r1);
    expect(p.complete).toBe(true);
    expect(p.done).toBe(1);
    expect(p.skipped).toBe(1);
    expect(p.pct).toBe(100);
  });

  it('tracks start, pause, resume and finish with timestamps', () => {
    let log = startRoutine({}, '2027-01-05', 'r1', 10000);
    let run = log['2027-01-05'].r1;
    expect(routineIsRunning(run)).toBe(true);
    expect(runElapsedMs(run, 40000)).toBe(30000);
    // Starting twice does not reset the running timer.
    log = startRoutine(log, '2027-01-05', 'r1', 50000);
    expect(log['2027-01-05'].r1.startedAt).toBe(10000);
    log = pauseRoutine(log, '2027-01-05', 'r1', 40000);
    run = log['2027-01-05'].r1;
    expect(routineIsRunning(run)).toBe(false);
    expect(run.elapsedMs).toBe(30000);
    expect(runElapsedMs(run, 900000)).toBe(30000);
    log = startRoutine(log, '2027-01-05', 'r1', 900000); // resume
    expect(routineIsRunning(log['2027-01-05'].r1)).toBe(true);
    log = completeRoutine(log, '2027-01-05', 'r1', 910000);
    run = log['2027-01-05'].r1;
    expect(run.completedAt).toBe(910000);
    expect(run.elapsedMs).toBe(40000);
    expect(routineIsRunning(run)).toBe(false);
    // Completing again is a no-op (no duplicate completion).
    expect(completeRoutine(log, '2027-01-05', 'r1', 999999)).toBe(log);
  });

  it('respects scheduled days, archive state and creation date', () => {
    expect(isRoutineOn(routine, '2027-01-05')).toBe(true);
    expect(isRoutineOn({ ...routine, days: [true, false, false, false, false, false, false] }, '2027-01-05')).toBe(false); // Tuesday
    expect(isRoutineOn({ ...routine, archived: true }, '2027-01-05')).toBe(false);
    expect(routinesOn([routine, { ...routine, id: 'r2', archived: true }], '2027-01-05').map((r) => r.id)).toEqual(['r1']);
  });

  it('computes routine statistics and streaks from real runs', () => {
    let log = completeRoutine(startRoutine({}, '2027-01-01', 'r1', 1000), '2027-01-01', 'r1', 5000);
    log = completeRoutine(startRoutine(log, '2027-01-02', 'r1', 1000), '2027-01-02', 'r1', 5000);
    const s = routineStats(log, routine, '2027-01-03');
    expect(s.completedDays).toBe(2);
    expect(s.scheduledDays).toBe(3);
    expect(s.currentStreak).toBe(2); // today is still open
    expect(s.consistency).toBe(67);
  });
});

describe('journal', () => {
  it('sanitises entries and keeps only real data', () => {
    const e = sanitiseJournalEntry({
      id: 'j1',
      date: '2027-01-05',
      template: 'unknown',
      title: ' Title ',
      body: 'Body',
      mood: 4,
      energy: 9,
      stress: 2,
      tags: ['Calm', 'calm', ' Work '],
    });
    expect(e).not.toBeNull();
    expect(e!.template).toBe('daily');
    expect(e!.mood).toBe(4);
    expect(e!.energy).toBeUndefined(); // out of range
    expect(e!.stress).toBe(2);
    expect(e!.tags).toEqual(['calm', 'work']);
    expect(sanitiseJournalEntry({ id: 'j2', date: 'bad' })).toBeNull();
    expect(sanitiseJournalEntry({ date: '2027-01-05' })).toBeNull();
  });

  it('searches and filters by mood, tag and date', () => {
    const entries = [
      { ...newJournalEntry('2027-01-01', 'daily'), title: 'Cold walk', body: 'Clear morning', mood: 4, tags: ['calm'], updatedAt: '2027-01-02T00:00:00Z' },
      { ...newJournalEntry('2027-01-03', 'gratitude'), title: 'Tea', body: 'Quiet evening with family', mood: 2, tags: ['family'], updatedAt: '2027-01-03T00:00:00Z' },
    ];
    expect(filterJournal(entries, { query: 'walk' }).map((e) => e.title)).toEqual(['Cold walk']);
    expect(filterJournal(entries, { mood: 2 }).map((e) => e.title)).toEqual(['Tea']);
    expect(filterJournal(entries, { tag: 'CALM' }).map((e) => e.title)).toEqual(['Cold walk']);
    expect(filterJournal(entries, { from: '2027-01-02', to: '2027-01-04' }).map((e) => e.title)).toEqual(['Tea']);
    expect(filterJournal(entries, {})).toHaveLength(2);
  });

  it('knows when an entry has content', () => {
    expect(entryHasContent(newJournalEntry('2027-01-05'))).toBe(false);
    expect(entryHasContent({ ...newJournalEntry('2027-01-05'), mood: 3 })).toBe(true);
    expect(entryHasContent({ ...newJournalEntry('2027-01-05'), body: 'Hi' })).toBe(true);
  });

  it('drafts a weekly review from real records only', () => {
    const today = '2027-01-07';
    const state = emptyState({
      habits: [habit({ id: 'h1', startDate: '2027-01-01' })],
      habitLog: doneLog('h1', days('2027-01-01', 6)),
      focusLog: { '2027-01-05': { minutes: 25, sessions: 1 } },
      goals: [{ id: 'g1', title: 'Finish draft', why: '', category: 'Growth', month: 0, focus: false, milestones: [], deadline: '2027-01-12', progressMode: 'manual', manualProgress: 40 }],
    });
    const draft = weeklyReviewDraft(state, today);
    expect(draft.title).toBe('Week of 2027-01-01 to 2027-01-07');
    expect(draft.body).toContain('6 of 7 check-ins');
    expect(draft.body).toContain('25m in 1 session');
    expect(draft.body).toContain('Finish draft');
    expect(draft.body).toContain('40%');
    expect(draft.body).toContain('Goals average progress');
  });
});

describe('insights engine', () => {
  it('resolves presets and clamped custom ranges with a previous period', () => {
    const p = resolvePeriod('30', '2027-01-31');
    expect(p.startKey).toBe('2027-01-02');
    expect(p.endKey).toBe('2027-01-31');
    expect(p.days).toBe(30);
    expect(p.prevEndKey).toBe('2027-01-01');
    expect(p.prevStartKey).toBe('2026-12-03');
    const c = resolvePeriod('custom', '2027-01-31', '2027-01-10', '2027-02-15');
    expect(c.endKey).toBe('2027-01-31'); // clamped to today
    expect(c.startKey).toBe('2027-01-10');
    expect(c.days).toBe(22);
    const bad = resolvePeriod('custom', '2027-01-31', '', '');
    expect(bad.days).toBe(30);
    expect(bad.startKey).toBe('2027-01-02');
  });

  it('says so when there is not enough data, and never invents insights', () => {
    const state = emptyState();
    const period = resolvePeriod('30', '2027-01-31');
    const list = buildInsightList(state, period, '2027-01-31');
    expect(list).toHaveLength(1);
    expect(list[0].id).toBe('no-habits');
    expect(list[0].confidence).toBe('low');
  });

  it('builds insights from real numbers with evidence and confidence', () => {
    const today = '2027-01-31';
    const start = '2026-12-01';
    const all = days(start, 62); // 1 Dec 2026 .. 31 Jan 2027
    const h1 = habit({ id: 'h1', name: 'Walk', startDate: start, graceDays: 0 });
    const h2 = habit({ id: 'h2', name: 'Read', startDate: start, graceDays: 0 });
    const log = doneLog('h1', all);
    for (const [key, day] of Object.entries(doneLog('h2', all.filter((_, i) => i % 2 === 0)))) {
      log[key] = { ...(log[key] ?? {}), ...day };
    }
    const state = emptyState({ habits: [h1, h2], habitLog: log });
    const period = resolvePeriod('30', today);
    const list = buildInsightList(state, period, today);
    expect(list.some((i) => i.id === 'habit-best')).toBe(true);
    expect(list.some((i) => i.id === 'habit-worst')).toBe(true);
    for (const ins of list) {
      expect(ins.evidence.length).toBeGreaterThan(10);
      expect(['low', 'medium', 'high']).toContain(ins.confidence);
      expect(ins.detail).not.toMatch(/guarantee|prove|cure/i);
    }
    const overview = buildOverview(state, period, today);
    expect(overview.habitScheduled).toBe(60);
    expect(overview.habitRate).toBe(75);
    expect(overview.prevHabitRate).toBe(75);
    const rows = habitPerformance(state, period, today);
    expect(rows[0].name).toBe('Walk');
    expect(rows[0].rate).toBe(100);
    expect(rows[1].rate).toBe(50);
  });

  it('counts focus, journal mood, routines and goals in the overview', () => {
    const today = '2027-01-10';
    const state = emptyState({
      focusLog: { '2027-01-09': { minutes: 50, sessions: 2 }, '2027-01-10': { minutes: 25, sessions: 1 } },
      journal: [
        { id: 'j1', date: '2027-01-08', template: 'daily', title: '', body: 'x', mood: 4, energy: 3, stress: 2, createdAt: 'a', updatedAt: 'a' },
        { id: 'j2', date: '2027-01-09', template: 'daily', title: '', body: 'y', mood: 2, createdAt: 'b', updatedAt: 'b' },
      ],
      goals: [{ id: 'g1', title: 'G', why: '', category: 'Growth', month: 0, focus: false, milestones: [], progressMode: 'manual', manualProgress: 50, deadline: '2027-01-15' }],
      routineLog: { '2027-01-09': { r1: { done: [], skipped: [], completedAt: 1 } } },
    });
    const period = resolvePeriod('7', today);
    const o = buildOverview(state, period, today);
    expect(o.focusMinutes).toBe(75);
    expect(o.focusSessions).toBe(3);
    expect(o.focusActiveDays).toBe(2);
    expect(o.journalEntries).toBe(2);
    expect(o.avgMood).toBe(3);
    expect(o.avgEnergy).toBe(3);
    expect(o.avgStress).toBe(2);
    expect(o.routineCompletions).toBe(1);
    expect(o.goalsAvg).toBe(50);
    expect(o.goalsClosing.map((g) => g.id)).toEqual(['g1']);
    expect(moodTrend(state, period, today).length).toBeGreaterThan(0);
  });
});

describe('experiments', () => {
  it('compares baseline and experiment periods only when both have enough data', () => {
    const exp = {
      id: 'x1',
      name: 'No phone',
      hypothesis: '',
      startDate: '2027-01-20',
      endDate: '2027-02-05',
      baselineDays: 14,
      habitIds: ['h1'],
      observations: [{ date: '2027-01-21', note: 'Calmer', mood: 4 }],
    };
    const h = habit({ id: 'h1', startDate: '2027-01-01' });
    const log = doneLog('h1', days('2027-01-06', 31)); // 6 Jan .. 5 Feb
    const cmp = compareExperiment(exp, [h], log, '2027-02-05');
    expect(cmp.sufficient).toBe(true);
    expect(cmp.baselineScheduled).toBe(14);
    expect(cmp.duringScheduled).toBe(17);
    expect(cmp.baselineRate).toBe(100);
    expect(cmp.duringRate).toBe(100);
    expect(cmp.delta).toBe(0);
    expect(cmp.averageMood).toBe(4);
    expect(cmp.reason).toMatch(/not scientific proof/i);

    const shortExp = { ...exp, startDate: '2027-01-03', endDate: '2027-01-05', baselineDays: 3 };
    const short = compareExperiment(shortExp, [h], doneLog('h1', days('2027-01-01', 5)), '2027-01-10');
    expect(short.sufficient).toBe(false);
    expect(short.reason).toMatch(/at least 7/i);
    const none = compareExperiment({ ...exp, habitIds: [] }, [h], log, '2027-02-05');
    expect(none.sufficient).toBe(false);
  });
});

describe('reminders', () => {
  it('handles quiet hours that cross midnight', () => {
    expect(inQuietHours(23 * 60, '22:00', '07:00')).toBe(true);
    expect(inQuietHours(6 * 60 + 30, '22:00', '07:00')).toBe(true);
    expect(inQuietHours(12 * 60, '22:00', '07:00')).toBe(false);
    expect(inQuietHours(13 * 60, '12:00', '14:00')).toBe(true);
    expect(inQuietHours(13 * 60, '14:00', '14:00')).toBe(false);
  });

  it('stays silent when reminders are disabled', () => {
    const state = emptyState({ habits: [habit({ id: 'h1', time: '09:00' })], habitLog: {} });
    expect(dueReminders(state, new Date(2027, 0, 10, 9, 5))).toEqual([]);
  });

  it('fires a habit reminder once inside the 10-minute window and skips done habits', () => {
    const base = emptyState({
      habits: [habit({ id: 'h1', time: '09:00', startDate: '2027-01-01' })],
      habitLog: {},
      settings: { ...emptyState().settings, reminders: { ...emptyState().settings.reminders, enabled: true } },
    });
    const due = dueReminders(base, new Date(2027, 0, 10, 9, 5));
    expect(due).toHaveLength(1);
    expect(due[0].id).toBe('2027-01-10:habit:h1:09:00');
    expect(dueReminders(base, new Date(2027, 0, 10, 9, 20))).toEqual([]);
    expect(dueReminders(base, new Date(2027, 0, 10, 8, 59))).toEqual([]);

    const done = { ...base, habitLog: doneLog('h1', ['2027-01-10']) };
    expect(dueReminders(done, new Date(2027, 0, 10, 9, 5))).toEqual([]);

    const quiet = dueReminders(base, new Date(2027, 0, 10, 22, 30));
    expect(quiet).toEqual([]); // quiet hours
  });

  it('fires routine and goal reminders, and respects per-type switches', () => {
    const state = emptyState({
      goals: [{ id: 'g1', title: 'Finish draft', why: '', category: 'Growth', month: 0, focus: false, milestones: [], progressMode: 'manual', manualProgress: 40, deadline: '2027-01-12' }],
      routines: [{ id: 'r1', name: 'Morning', description: '', icon: 'sun', color: '#c97258', days: [true, true, true, true, true, true, true], time: '07:00', steps: [{ id: 's1', title: 'One' }], createdAt: '2027-01-01' }],
      settings: { ...emptyState().settings, reminders: { ...emptyState().settings.reminders, enabled: true } },
    });
    const morning = dueReminders(state, new Date(2027, 0, 10, 7, 2));
    expect(morning.some((r) => r.kind === 'routine')).toBe(true);
    const later = dueReminders(state, new Date(2027, 0, 10, 11, 0));
    expect(later.map((r) => r.kind)).toEqual(['goal']);
    expect(later[0].body).toMatch(/40%/);

    const daily = new Date(2027, 0, 10, 21, 32);
    expect(dueReminders(state, daily).some((r) => r.kind === 'daily-review')).toBe(true);
    const weekly = new Date(2027, 0, 10, 18, 1); // Sunday 10 Jan 2027
    expect(dueReminders(state, weekly).some((r) => r.kind === 'weekly-review')).toBe(true);

    const off = { ...state, settings: { ...state.settings, reminders: { ...state.settings.reminders, goals: false, dailyReview: false } } };
    expect(dueReminders(off, new Date(2027, 0, 10, 11, 0))).toEqual([]);
    expect(dueReminders(off, daily).some((r) => r.kind === 'daily-review')).toBe(false);
  });
});
