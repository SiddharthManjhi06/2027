import { describe, expect, it } from 'vitest';
import { addFocusSession, focusDailySeries, focusFor, focusLogFromLegacy, focusRangeTotals, focusWeeklySeries } from '../focusLogic';
import { averageGoalPercent, closingGoals, goalDeadlineKey, goalPercent, goalProgressMode } from '../goalLogic';
import type { Goal } from '../types';
import { habit, doneLog, days, emptyState } from './helpers';

function ts(y: number, m: number, d: number, h: number, min: number): number {
  return new Date(y, m - 1, d, h, min, 0, 0).getTime();
}

describe('focus attribution', () => {
  it('adds a normal session to the local day and counts one session', () => {
    const log = addFocusSession({}, [{ start: ts(2027, 1, 10, 10, 0), end: ts(2027, 1, 10, 10, 25) }], 25);
    expect(log['2027-01-10']).toEqual({ minutes: 25, sessions: 1 });
    expect(log['2027-01-11']).toBeUndefined();
  });

  it('splits a session across local midnight and counts the session on its start day', () => {
    const log = addFocusSession({}, [{ start: ts(2027, 1, 10, 23, 30), end: ts(2027, 1, 11, 0, 30) }], 60);
    expect(log['2027-01-10']).toEqual({ minutes: 30, sessions: 1 });
    expect(log['2027-01-11']).toEqual({ minutes: 30, sessions: 0 });
  });

  it('shares odd minutes by the largest-remainder rule so the total is exact', () => {
    // two equal one-minute parts, five minutes in total: first day gets the extra minute
    const log = addFocusSession({}, [{ start: ts(2027, 1, 10, 23, 59), end: ts(2027, 1, 11, 0, 1) }], 5);
    expect(log['2027-01-10']?.minutes).toBe(3);
    expect(log['2027-01-11']?.minutes).toBe(2);
    const total = Object.values(log).reduce((n, d) => n + d.minutes, 0);
    expect(total).toBe(5);
  });

  it('handles paused sessions made of several segments on the same day', () => {
    const log = addFocusSession(
      {},
      [
        { start: ts(2027, 1, 10, 9, 0), end: ts(2027, 1, 10, 9, 10) },
        { start: ts(2027, 1, 10, 9, 20), end: ts(2027, 1, 10, 9, 35) },
      ],
      25,
    );
    expect(log['2027-01-10']).toEqual({ minutes: 25, sessions: 1 });
  });

  it('keeps existing history and adds to the same day', () => {
    const first = addFocusSession({}, [{ start: ts(2027, 1, 10, 9, 0), end: ts(2027, 1, 10, 9, 25) }], 25);
    const second = addFocusSession(first, [{ start: ts(2027, 1, 10, 11, 0), end: ts(2027, 1, 10, 11, 50) }], 50);
    expect(second['2027-01-10']).toEqual({ minutes: 75, sessions: 2 });
  });

  it('does not count sessions when asked not to (breaks)', () => {
    const log = addFocusSession({}, [{ start: ts(2027, 1, 10, 10, 0), end: ts(2027, 1, 10, 10, 5) }], 5, false);
    expect(log['2027-01-10']).toEqual({ minutes: 5, sessions: 0 });
  });

  it('ignores empty or reversed segments', () => {
    expect(addFocusSession({}, [{ start: ts(2027, 1, 10, 10, 0), end: ts(2027, 1, 10, 10, 0) }], 25)).toEqual({});
    expect(addFocusSession({}, [], 25)).toEqual({});
    expect(addFocusSession({}, [{ start: ts(2027, 1, 10, 10, 0), end: ts(2027, 1, 10, 10, 10) }], 0)).toEqual({});
  });

  it('builds a legacy focus log without inventing history', () => {
    // past is oldest first: [3 days ago, 2 days ago, yesterday]
    const log = focusLogFromLegacy('2027-01-10', 30, 2, [10, 0, 20]);
    expect(log['2027-01-10']).toEqual({ minutes: 30, sessions: 2 });
    expect(log['2027-01-07']?.minutes).toBe(10);
    expect(log['2027-01-08']).toBeUndefined(); // zero day is not stored
    expect(log['2027-01-09']?.minutes).toBe(20);
    expect(Object.keys(log)).toHaveLength(3);
  });

  it('reads today’s totals from the log and resets to zero on a new day', () => {
    const log = { '2027-01-10': { minutes: 50, sessions: 2 } };
    expect(focusFor(log, '2027-01-10')).toEqual({ minutes: 50, sessions: 2 });
    expect(focusFor(log, '2027-01-11')).toEqual({ minutes: 0, sessions: 0 });
  });

  it('builds daily and weekly series and range totals', () => {
    const log = { '2027-01-08': { minutes: 20, sessions: 1 }, '2027-01-10': { minutes: 30, sessions: 1 }, '2027-01-16': { minutes: 40, sessions: 2 } };
    const daily = focusDailySeries(log, '2027-01-10', 3);
    expect(daily.map((p) => p.minutes)).toEqual([20, 0, 30]);
    const totals = focusRangeTotals(log, '2027-01-08', '2027-01-16');
    expect(totals.minutes).toBe(90);
    expect(totals.sessions).toBe(4);
    expect(totals.activeDays).toBe(3);
    const weekly = focusWeeklySeries(log, '2027-01-16', 2);
    expect(weekly).toHaveLength(2);
    expect(weekly[0].minutes).toBe(20); // 3..9 Jan
    expect(weekly[1].minutes).toBe(70); // 10..16 Jan
  });
});

describe('goal progress', () => {
  const base: Goal = { id: 'g1', title: 'Goal', why: '', category: 'Growth', month: 11, focus: false, milestones: [] };

  it('uses milestones by default and handles an empty list', () => {
    expect(goalProgressMode(base)).toBe('milestones');
    expect(goalPercent({ ...base, milestones: [{ id: 'm1', title: 'a', done: true }, { id: 'm2', title: 'b', done: false }] })).toBe(50);
    expect(goalPercent(base)).toBe(0);
  });

  it('manual and numeric modes use only their own value', () => {
    expect(goalPercent({ ...base, progressMode: 'manual', manualProgress: 130 })).toBe(100);
    expect(goalPercent({ ...base, progressMode: 'manual', manualProgress: -10 })).toBe(0);
    expect(goalPercent({ ...base, progressMode: 'numeric', numericTarget: 100, currentValue: 25 })).toBe(25);
    expect(goalPercent({ ...base, progressMode: 'numeric', numericTarget: 0, currentValue: 25 })).toBe(0);
    // A done milestone must not leak into numeric or manual progress.
    const g = { ...base, progressMode: 'numeric' as const, numericTarget: 10, currentValue: 2, milestones: [{ id: 'm1', title: 'done', done: true }] };
    expect(goalPercent(g)).toBe(20);
  });

  it('habit mode averages linked habit consistency and ignores milestones', () => {
    const h = habit({ id: 'h1', goalId: 'g1', startDate: '2027-01-01' });
    const log = doneLog('h1', ['2027-01-01', '2027-01-02', '2027-01-03']);
    const g: Goal = { ...base, progressMode: 'habits', milestones: [{ id: 'm1', title: 'done', done: true }], deadline: '2027-12-31' };
    expect(goalPercent(g, [h], log, '2027-01-04')).toBe(75);
    expect(goalPercent(g, [], log, '2027-01-04')).toBe(0);
  });

  it('averages active goals only and reads deadlines', () => {
    const st = emptyState({
      habits: [habit({ id: 'h1' })],
      goals: [
        { ...base, id: 'g1', progressMode: 'manual', manualProgress: 80 },
        { ...base, id: 'g2', progressMode: 'manual', manualProgress: 20 },
        { ...base, id: 'g3', progressMode: 'manual', manualProgress: 0, archived: true },
      ],
    });
    expect(averageGoalPercent(st.goals, st.habits, st.habitLog, '2027-01-10')).toBe(50);
    expect(goalDeadlineKey({ ...base, month: 1 })).toBe('2027-02-28');
    expect(goalDeadlineKey({ ...base, month: 1, deadline: '2027-02-15' })).toBe('2027-02-15');
  });

  it('lists closing goals within the window and skips complete or archived ones', () => {
    const goals: Goal[] = [
      { ...base, id: 'soon', progressMode: 'manual', manualProgress: 30, deadline: '2027-01-20' },
      { ...base, id: 'done', progressMode: 'manual', manualProgress: 100, deadline: '2027-01-15' },
      { ...base, id: 'far', progressMode: 'manual', manualProgress: 10, deadline: '2027-02-01' },
      { ...base, id: 'arch', progressMode: 'manual', manualProgress: 10, deadline: '2027-01-15', archived: true },
      { ...base, id: 'past', progressMode: 'manual', manualProgress: 10, deadline: '2027-01-01' },
    ];
    const closing = closingGoals(goals, [], {}, '2027-01-10', 14);
    expect(closing.map((c) => c.goal.id)).toEqual(['soon']);
    expect(closing[0].daysLeft).toBe(10);
    expect(closing[0].pct).toBe(30);
  });
});

export { days };
