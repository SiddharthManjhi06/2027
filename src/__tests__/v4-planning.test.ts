import { describe, expect, it } from 'vitest';
import type { Goal, PlannerState, Task } from '../types';
import { goalDeadlineKey, goalHealth, milestoneBlocker, planGoalRecovery, goalYear } from '../goalLogic';
import {
  buildConsistencyReport,
  executionConsistency,
  goalAttention,
  habitConsistency,
  recoverySummary,
  resolveConsistencyRange,
} from '../consistencyLogic';
import {
  cleanLetters,
  cleanProfile,
  cleanVisions,
  defaultLifeAreas,
  emptyVision,
  lifeBalance,
  lifeTimeline,
  monthFacts,
  quarterFacts,
  sanitiseLifeArea,
  sanitiseMonthPlan,
  sanitiseVision,
  weekPlanFacts,
  weekWorkload,
} from '../planLogic';
import { STATE_VERSION, normaliseState } from '../stateSchema';
import { mergeStates } from '../dataTransfer';
import { doneLog, emptyState, habit } from './helpers';

const TODAY = '2027-03-31';

function goal(over: Partial<Goal> = {}): Goal {
  return {
    id: 'g1',
    title: 'Test goal',
    why: '',
    category: 'Growth',
    month: 5, // June 2027
    focus: false,
    milestones: [
      { id: 'm1', title: 'One', done: true },
      { id: 'm2', title: 'Two', done: true },
      { id: 'm3', title: 'Three', done: false },
      { id: 'm4', title: 'Four', done: false },
    ],
    ...over,
  };
}

function task(over: Partial<Task> = {}): Task {
  return { id: 't1', title: 'Task', area: 'Work', minutes: 30, done: false, pinned: false, ...over };
}

describe('goal health and recovery (version 4)', () => {
  it('marks a goal on track when progress keeps up with time', () => {
    // 2027-01-01 to 2027-06-30 = 180 days. On 2027-03-31, 89 days passed = 49% expected, 50% done.
    const h = goalHealth(goal(), [], {}, TODAY);
    expect(h.state).toBe('on-track');
    expect(h.expected).toBe(49);
    expect(h.pct).toBe(50);
    expect(h.daysLeft).toBe(91);
    expect(h.pacePerWeek).toBeCloseTo(3.8, 0);
    expect(h.reason).toMatch(/50% done/);
  });

  it('uses transparent gap rules for needs attention and at risk', () => {
    const half = goal({
      milestones: [
        { id: 'm1', title: 'a', done: true },
        { id: 'm2', title: 'b', done: false },
      ],
    });
    // On 2027-04-20: 109/180 = 61% expected, 50% done -> gap -11 -> needs attention.
    expect(goalHealth(half, [], {}, '2027-04-20').state).toBe('needs-attention');
    // On 2027-06-01: 151/180 = 84% expected, 50% done -> gap -34 -> at risk.
    const risk = goalHealth(half, [], {}, '2027-06-01');
    expect(risk.state).toBe('at-risk');
    expect(risk.pacePerWeek).toBeGreaterThan(10);
  });

  it('reports completed, paused, overdue and not started', () => {
    const done = goal({ milestones: [{ id: 'm1', title: 'a', done: true }] });
    expect(goalHealth(done, [], {}, '2027-12-01').state).toBe('completed');
    expect(goalHealth(goal({ paused: true }), [], {}, TODAY).state).toBe('paused');
    const over = goalHealth(goal(), [], {}, '2027-07-02');
    expect(over.state).toBe('overdue');
    expect(over.daysLeft).toBeLessThan(0);
    expect(over.pacePerWeek).toBeNull();
    const future = goal({ startDate: '2027-05-01' });
    expect(goalHealth(future, [], {}, '2027-04-01').state).toBe('not-started');
  });

  it('returns a pause or a later deadline for a goal that is behind, and never changes the goal', () => {
    const g = goal();
    const ok = planGoalRecovery(g, [], {}, TODAY);
    expect(ok.suggestedDeadline).toBeNull();
    expect(ok.health.state).toBe('on-track');

    const late = planGoalRecovery(g, [], {}, '2027-07-10');
    expect(late.health.state).toBe('overdue');
    expect(late.suggestedDeadline).not.toBeNull();
    expect(late.suggestedDeadline as string > '2027-07-10').toBe(true);
    expect(late.projectedFinish).not.toBeNull();
    expect(late.summary).toMatch(/Nothing changes unless you choose it/);
    // The goal itself is untouched.
    expect(g.deadline).toBeUndefined();
    expect(g.milestones.filter((m) => m.done).length).toBe(2);
  });

  it('lists missed milestones and the next unblocked step', () => {
    const g = goal({
      milestones: [
        { id: 'm1', title: 'First', done: false, dueDate: '2027-02-01' },
        { id: 'm2', title: 'Second', done: false, dependsOn: 'm1' },
        { id: 'm3', title: 'Third', done: true, dueDate: '2027-01-15' },
      ],
    });
    const rec = planGoalRecovery(g, [], {}, TODAY);
    expect(rec.missed.map((m) => m.title)).toEqual(['First']);
    expect(rec.nextStep?.id).toBe('m1');
    expect(milestoneBlocker(g, g.milestones[1])?.id).toBe('m1');
    g.milestones[0].done = true;
    expect(milestoneBlocker(g, g.milestones[1])).toBeNull();
  });

  it('supports goals in other years without a hardcoded 2027', () => {
    const g2028 = goal({ year: 2028, month: 0 });
    expect(goalYear(g2028)).toBe(2028);
    expect(goalDeadlineKey(g2028)).toBe('2028-01-31');
    // Leap year February.
    expect(goalDeadlineKey(goal({ year: 2028, month: 1 }))).toBe('2028-02-29');
    expect(goalDeadlineKey(goal({ year: 2027, month: 1 }))).toBe('2027-02-28');
    // A deadline always wins over the year field.
    expect(goalDeadlineKey(goal({ year: 2028, deadline: '2029-03-04' }))).toBe('2029-03-04');
  });
});

describe('consistency engine (version 4)', () => {
  it('counts full, minimum, missed, excused and recovery days apart', () => {
    const h = habit({ id: 'h1', type: 'number', target: 20, minTarget: 2, startDate: '2027-01-01' });
    const log = {
      '2027-01-01': { h1: { value: 20 } }, // full
      '2027-01-02': { h1: { value: 2 } }, // minimum only
      // 2027-01-03 missed
      '2027-01-04': { h1: { value: 5 } }, // minimum, recovery day
      '2027-01-05': { h1: { value: 0, skipped: true } }, // rest
      '2027-01-06': { h1: { value: 1 } }, // partial, below minimum
    };
    const c = habitConsistency([h], log, '2027-01-01', '2027-01-07', '2027-01-07');
    expect(c.scheduled).toBe(7);
    expect(c.full).toBe(1);
    expect(c.minimumOnly).toBe(2);
    expect(c.done).toBe(3);
    expect(c.partial).toBe(1);
    expect(c.missed).toBe(1); // only 3 Jan; today stays open
    expect(c.excused).toBe(1);
    expect(c.recovery).toBe(1);
    expect(c.fullRate).toBe(14);
    expect(c.completionRate).toBe(43);
  });

  it('never counts unscheduled days as misses', () => {
    const h = habit({ id: 'h1', schedule: 'weekdays', week: [true, true, true, true, true, false, false], startDate: '2027-01-01' }); // 1 Jan 2027 is a Friday
    const c = habitConsistency([h], {}, '2027-01-01', '2027-01-03', '2027-01-03'); // Fri, Sat, Sun
    expect(c.scheduled).toBe(1);
    expect(c.missed).toBe(1);
  });

  it('execution consistency excludes cancelled tasks from the failure count', () => {
    const e = executionConsistency(
      [
        task({ id: 'a', done: true, doneDate: '2027-01-02', dueDate: '2027-01-02' }),
        task({ id: 'b', dueDate: '2027-01-03', movedCount: 2 }),
        task({ id: 'c', cancelled: true, dueDate: '2027-01-03' }),
        task({ id: 'd', done: true, doneDate: '2027-01-04' }),
      ],
      '2027-01-05',
      '2027-01-01',
      '2027-01-07',
    );
    expect(e.planned).toBe(3);
    expect(e.completed).toBe(2);
    expect(e.cancelled).toBe(1);
    expect(e.overdue).toBe(1);
    expect(e.rescheduled).toBe(1);
    expect(e.completionRate).toBe(67);
  });

  it('resolves ranges for 7/30/90 days, quarter and year', () => {
    expect(resolveConsistencyRange('7', '2027-03-31')).toMatchObject({ startKey: '2027-03-25', endKey: '2027-03-31' });
    expect(resolveConsistencyRange('quarter', '2027-05-15')).toMatchObject({ startKey: '2027-04-01', endKey: '2027-06-30' });
    expect(resolveConsistencyRange('year', '2027-05-15')).toMatchObject({ startKey: '2027-01-01', endKey: '2027-12-31' });
  });

  it('builds a four-dimension report from real records', () => {
    const h = habit({ id: 'h1', startDate: '2027-01-01' });
    const state = emptyState({
      habits: [h],
      habitLog: doneLog('h1', ['2027-01-01', '2027-01-02', '2027-01-04']),
      focusLog: { '2027-01-02': { minutes: 50, sessions: 2 }, '2027-01-04': { minutes: 25, sessions: 1 } },
      tasks: [task({ id: 't1', dueDate: '2027-01-02', done: true, doneDate: '2027-01-02' })],
      goals: [goal({ startDate: '2027-01-01', deadline: '2027-01-31' })],
      profile: { ...emptyState().profile, weeklyFocusTarget: 7 },
    });
    const report = buildConsistencyReport(state, resolveConsistencyRange('7', '2027-01-07'), '2027-01-07');
    expect(report.habits.scheduled).toBe(7);
    expect(report.habits.done).toBe(3);
    expect(report.habits.recovery).toBe(1); // 4 Jan after a miss on 3 Jan
    expect(report.focus.minutes).toBe(75);
    expect(report.focus.sessions).toBe(3);
    expect(report.focus.plannedSessions).toBe(7);
    expect(report.focus.sessionRate).toBe(43);
    expect(report.execution.completed).toBe(1);
    expect(report.goals.active).toBe(1);
    expect(report.goals.milestonesDone).toBe(2);
  });

  it('turns on the recovery plan after a gap of 3 days and lists minimum versions', () => {
    const h = habit({ id: 'h1', name: 'Read', type: 'number', target: 20, minTarget: 2, unit: 'pages', startDate: '2027-01-01' });
    const state = emptyState({
      habits: [h],
      habitLog: doneLog('h1', ['2027-01-01']),
      tasks: [task({ id: 't1', title: 'Old task', dueDate: '2027-01-02' })],
    });
    const rec = recoverySummary(state, '2027-01-06');
    // Last activity is 1 Jan (the habit check-in). The open task's due date is not activity.
    expect(rec.lastActiveKey).toBe('2027-01-01');
    expect(rec.gapDays).toBe(5);
    expect(rec.needsRecovery).toBe(true);
    expect(rec.overdueTasks.map((t) => t.id)).toEqual(['t1']);
    expect(rec.dueHabits[0].minimum).toBe('2 pages');
    expect(rec.message).toMatch(/normal/);
    // With a check-in yesterday, no recovery is needed.
    const fresh = recoverySummary({ ...state, journal: [{ id: 'j1', date: '2027-01-05', template: 'daily', title: '', body: '', createdAt: '', updatedAt: '' }] }, '2027-01-06');
    expect(fresh.gapDays).toBe(1);
    expect(fresh.needsRecovery).toBe(false);
  });

  it('finds goals with no action for 14 days or more', () => {
    const quiet = goal({
      id: 'gq',
      startDate: '2027-01-01',
      deadline: '2027-12-31',
      milestones: [
        { id: 'm1', title: 'a', done: true, doneDate: '2027-01-05' },
        { id: 'm2', title: 'b', done: false },
      ],
    });
    const active = goal({
      id: 'ga',
      startDate: '2027-01-01',
      deadline: '2027-12-31',
      milestones: [
        { id: 'm1', title: 'a', done: true, doneDate: '2027-01-25' },
        { id: 'm2', title: 'b', done: false },
      ],
    });
    const att = goalAttention(emptyState({ goals: [quiet, active] }), '2027-02-01');
    expect(att.find((a) => a.goal.id === 'gq')?.quiet).toBe(true);
    expect(att.find((a) => a.goal.id === 'ga')?.quiet).toBe(false);
  });
});

describe('planning engine (version 4)', () => {
  it('checks weekly workload against the profile and finds overloaded days', () => {
    const state = emptyState({
      profile: { ...emptyState().profile, availableMinutes: 120 },
      tasks: [
        task({ id: 'a', minutes: 60, dueDate: '2027-03-29' }), // Monday
        task({ id: 'b', minutes: 120, dueDate: '2027-03-30' }), // Tuesday
        task({ id: 'c', minutes: 60, dueDate: '2027-03-30' }), // Tuesday
        task({ id: 'd', minutes: 90, dueDate: '2027-03-29', done: true }),
        task({ id: 'e', minutes: 90, dueDate: '2027-03-29', cancelled: true }),
      ],
    });
    const w = weekWorkload(state, '2027-03-29');
    expect(w.days[0].planned).toBe(60);
    expect(w.days[0].level).toBe('balanced');
    expect(w.days[1].planned).toBe(180);
    expect(w.days[1].level).toBe('overloaded');
    expect(w.overloadedDays).toEqual(['2027-03-30']);
    expect(w.plannedTotal).toBe(240);
    expect(w.availableTotal).toBe(840);
    expect(w.level).toBe('light');
  });

  it('summarises the previous week from real records', () => {
    const h = habit({ id: 'h1', startDate: '2027-01-01' });
    const state = emptyState({
      habits: [h],
      habitLog: doneLog('h1', ['2027-03-22', '2027-03-24']),
      focusLog: { '2027-03-23': { minutes: 50, sessions: 2 } },
      tasks: [
        task({ id: 't1', done: true, dueDate: '2027-03-24', doneDate: '2027-03-24' }),
        task({ id: 't2', title: 'Old open task', dueDate: '2027-03-23' }),
      ],
      goals: [goal({ id: 'g1', startDate: '2027-01-01', deadline: '2027-12-31' })],
    });
    const facts = weekPlanFacts(state, '2027-03-29', '2027-03-29');
    expect(facts.prevStart).toBe('2027-03-22');
    expect(facts.prevEnd).toBe('2027-03-28');
    expect(facts.habitDone).toBe(2);
    expect(facts.habitScheduled).toBe(7);
    expect(facts.focusMinutes).toBe(50);
    expect(facts.focusSessions).toBe(2);
    expect(facts.unfinished.map((t) => t.id)).toEqual(['t2']);
    expect(facts.accomplishments.join(' ')).toMatch(/2 of 7 habit check-ins/);
    expect(facts.accomplishments.join(' ')).toMatch(/1 task finished/);
  });

  it('compares a monthly numeric target with the real updates', () => {
    const numeric = goal({
      id: 'gn',
      progressMode: 'numeric',
      numericTarget: 100,
      numericUnit: 'pages',
      year: 2027,
      updates: [
        { date: '2027-01-20', value: 10 },
        { date: '2027-02-03', value: 18 },
        { date: '2027-02-20', value: 25 },
      ],
    });
    const state = emptyState({
      goals: [numeric],
      monthPlans: { '2027-02': { priorities: ['', '', ''], targets: [{ goalId: 'gn', targetValue: 12 }], habitIds: [], constraints: '', events: '', review: { wentWell: '', neglected: '', change: '' } } },
    });
    const facts = monthFacts(state, 2027, 1, '2027-03-01');
    expect(facts.targetResults[0].actual).toBe(15); // 25 - 10
    expect(facts.targetResults[0].ok).toBe(true);
    expect(facts.key).toBe('2027-02');
    // A goal without updates in the month has no measured result yet.
    const empty = monthFacts(emptyState({ goals: [{ ...numeric, updates: [{ date: '2027-01-20', value: 10 }] }], monthPlans: state.monthPlans }), 2027, 1, '2027-03-01');
    expect(empty.targetResults[0].actual).toBeNull();
    expect(empty.targetResults[0].ok).toBeNull();
  });

  it('gives quarterly facts for goals that close in the quarter', () => {
    const state = emptyState({
      goals: [goal({ id: 'q1', deadline: '2027-05-15' }), goal({ id: 'q3', deadline: '2027-11-15' })],
      journal: [{ id: 'j1', date: '2027-05-01', template: 'daily', title: '', body: '', createdAt: '', updatedAt: '' }],
    });
    const facts = quarterFacts(state, 2027, 1, '2027-05-01');
    expect(facts.goals.map((g) => g.goal.id)).toEqual(['q1']);
    expect(facts.journalEntries).toBe(1);
    expect(facts.startKey).toBe('2027-04-01');
    expect(facts.endKey).toBe('2027-06-30');
  });

  it('computes life balance, lowest area and biggest gap', () => {
    const areas = defaultLifeAreas().map((a, i) => ({ ...a, rating: i === 0 ? 9 : 5, target: 8 }));
    const b = lifeBalance(areas, [{ date: '2027-01-01', ratings: { 'area-1': 7, 'area-2': 5 } }]);
    expect(b.lowest?.id).toBe('area-2');
    expect(b.biggestGap?.area.id).toBe('area-2');
    expect(b.biggestGap?.gap).toBe(3);
    expect(b.rows.find((r) => r.area.id === 'area-1')?.change).toBe(2);
    expect(b.balanceScore).toBeLessThan(70);
  });

  it('builds the life timeline only from dated records and leaves future events out', () => {
    const state = emptyState({
      goals: [goal({ id: 'g1', createdAt: '2027-01-01', milestones: [{ id: 'm1', title: 'Big step', done: true, doneDate: '2027-01-10' }, { id: 'm2', title: 'No date', done: true }] })],
      journal: [{ id: 'j1', date: '2027-01-05', template: 'daily', title: 'A quiet day', body: '', createdAt: '', updatedAt: '' }],
      letters: [{ id: 'l1', title: 'Future me', body: 'hello', writtenOn: '2027-01-02', openOn: '2027-12-31' }],
      achievements: { 'first-habit': '2027-01-03' },
    });
    const events = lifeTimeline(state, '2027-02-01');
    expect(events.map((e) => e.date)).toEqual(['2027-01-10', '2027-01-05', '2027-01-03', '2027-01-02', '2027-01-01']);
    expect(events.some((e) => e.title.includes('No date'))).toBe(false);
    expect(events.find((e) => e.type === 'letter')?.title).toMatch(/Future me/);
  });
});

describe('state version 4 and data safety', () => {
  it('upgrades a version 3 planner, keeps its records and adds safe v4 defaults', () => {
    const v3 = {
      version: 3,
      theme: 'dark',
      intention: 'Keep going',
      habits: [habit({ id: 'h1', name: 'Walk', startDate: '2027-01-01' })],
      habitLog: doneLog('h1', ['2027-01-02']),
      goals: [goal({ id: 'g1', title: 'Old goal' })],
      tasks: [{ id: 't1', title: 'Valid task', minutes: 30 }, { nothing: true }],
      settings: { themeMode: 'dark', weekStart: 1, timeFormat: '24h', dateFormat: 'dmy' },
      journal: [],
    };
    const state = normaliseState(v3, undefined, new Date(2026, 11, 28));
    expect(state.version).toBe(STATE_VERSION);
    expect(STATE_VERSION).toBe(4);
    expect(state.theme).toBe('dark');
    expect(state.intention).toBe('Keep going');
    expect(state.habits.map((h) => h.id)).toEqual(['h1']);
    expect(state.habitLog['2027-01-02']?.h1?.value).toBe(1);
    expect(state.goals[0].title).toBe('Old goal');
    // Invalid task rows are dropped; valid ones get clean defaults.
    expect(state.tasks.map((t) => t.id)).toEqual(['t1']);
    expect(state.tasks[0].dueDate).toBeUndefined();
    // New fields have safe defaults.
    expect(state.lifeAreas.length).toBeGreaterThanOrEqual(3);
    expect(state.profile.availableMinutes).toBeGreaterThan(0);
    expect(state.settings.accent).toBe('teal');
    expect(state.settings.reducedMotion).toBe(false);
    expect(state.visions).toEqual({});
    expect(state.letters).toEqual([]);
    expect(state.shutdowns).toEqual({});
    expect(state.settings.reminders.quietStart).toBe('22:00');
  });

  it('sanitises v4 goal links, milestone dependencies and dates', () => {
    const raw = {
      version: 4,
      tasks: [{ id: 't1', title: 'Task', minutes: 20, dueDate: 'not-a-date', doneDate: '2027-01-05', movedCount: 3, goalId: 'g1', cancelled: true }],
      goals: [
        {
          id: 'g1',
          title: 'Goal',
          category: 'Health',
          month: 3,
          milestones: [
            { id: 'm1', title: 'First', done: true, doneDate: '2027-02-01', dueDate: '2027-01-30' },
            { id: 'm2', title: 'Second', dependsOn: 'missing' },
            { id: 'm3', title: 'Third', dependsOn: 'm1' },
          ],
          priority: 'high',
          difficulty: 9,
          effortHours: 40,
          paused: true,
          parentId: 'g1',
          lifeAreaId: 'area-1',
          goalType: 'project',
        },
      ],
    };
    const state = normaliseState(raw, undefined, new Date(2026, 11, 28));
    const g = state.goals[0];
    expect(g.priority).toBe('high');
    expect(g.difficulty).toBe(5);
    expect(g.paused).toBe(true);
    expect(g.parentId).toBeUndefined(); // a goal cannot be its own parent
    expect(g.milestones[0].doneDate).toBe('2027-02-01');
    expect(g.milestones[1].dependsOn).toBeUndefined(); // missing dependency dropped
    expect(g.milestones[2].dependsOn).toBe('m1');
    expect(state.tasks[0].dueDate).toBeUndefined();
    expect(state.tasks[0].doneDate).toBe('2027-01-05');
    expect(state.tasks[0].cancelled).toBe(true);
    expect(state.tasks[0].movedCount).toBe(3);
  });

  it('sanitises vision, life area, month plan, letters and profile values', () => {
    const v = sanitiseVision({ theme: 'Calm', priorities: ['a', 'b'], milestones: [{ title: 'M', date: 'bad' }, { nothing: 1 }] }, 2028);
    expect(v?.year).toBe(2028);
    expect(v?.priorities.length).toBe(5);
    expect(v?.milestones.length).toBe(1);
    expect(v?.milestones[0].date).toBeUndefined();
    expect(cleanVisions({ nope: {}, 2027: { theme: 'x' } })['2027'].theme).toBe('x');
    expect(sanitiseLifeArea({ name: '  Health  ', rating: 44, target: -2, color: 'red' }, 0)).toMatchObject({ name: 'Health', rating: 10, target: 0 });
    expect(sanitiseLifeArea({ name: '' }, 0)).toBeNull();
    const mp = sanitiseMonthPlan({ priorities: ['a'], targets: [{ goalId: 'g', targetValue: 'x' }, { goalId: 'g2', targetValue: 3 }], habitIds: ['h1', 'h1'] });
    expect(mp?.priorities.length).toBe(3);
    expect(mp?.targets).toEqual([{ goalId: 'g2', targetValue: 3, note: undefined }]);
    expect(mp?.habitIds).toEqual(['h1']);
    const letters = cleanLetters([{ title: 'Hi', body: 'There', writtenOn: '2027-01-01', openOn: 'bad' }, { title: '', body: '' }]);
    expect(letters.length).toBe(1);
    expect(letters[0].openOn).toBe('2027-01-01');
    expect(cleanProfile({ workingHours: 'night', availableMinutes: 99999, weeklyFocusTarget: -3 })).toMatchObject({ workingHours: 'standard', availableMinutes: 900, weeklyFocusTarget: 0 });
    const empty = emptyVision(2027);
    expect(empty.priorities.length).toBe(5);
  });

  it('merge keeps current records and adds imported v4 records', () => {
    const current = emptyState({
      letters: [{ id: 'l1', title: 'Mine', body: 'a', writtenOn: '2027-01-01', openOn: '2027-12-31' }],
      visions: { '2027': { ...emptyVision(2027), theme: 'Mine' } },
      lifeHistory: [{ date: '2027-01-01', ratings: { 'area-1': 5 } }],
      shutdowns: { '2027-01-01': { completed: 'a', remains: '', learned: '', tomorrow: '', firstPriority: '', savedAt: '' } },
    });
    const incoming = emptyState({
      letters: [{ id: 'l2', title: 'Theirs', body: 'b', writtenOn: '2027-01-02', openOn: '2027-12-31' }],
      visions: { '2027': { ...emptyVision(2027), theme: 'Theirs' }, '2028': { ...emptyVision(2028), theme: 'Next' } },
      lifeHistory: [{ date: '2027-01-02', ratings: { 'area-1': 7 } }],
      weekPlans: { '2027-01-04': { topThree: ['a', '', ''], notes: '' } },
    });
    const merged: PlannerState = mergeStates(current, incoming);
    expect(merged.letters.map((l) => l.id).sort()).toEqual(['l1', 'l2']);
    expect(merged.visions['2027'].theme).toBe('Theirs');
    expect(merged.visions['2028'].theme).toBe('Next');
    expect(merged.lifeHistory.map((h) => h.date)).toEqual(['2027-01-01', '2027-01-02']);
    expect(merged.shutdowns['2027-01-01'].completed).toBe('a');
    expect(merged.weekPlans['2027-01-04'].topThree[0]).toBe('a');
  });
});
