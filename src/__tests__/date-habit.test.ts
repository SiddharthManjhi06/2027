import { describe, expect, it } from 'vitest';
import { addDaysKey, diffDays, habitStats, isScheduledOn, migrateLegacyHabits, rangeSummary, sanitiseHabit, weekStartKey } from '../habitLogic';
import { dayKey, formatClock, formatDateKey, monthMatrix, parseDayKey, weekDays, weekdayLabels } from '../utils';
import { habit, doneLog, days } from './helpers';

describe('local date utilities', () => {
  it('adds days across month, year and leap boundaries', () => {
    expect(addDaysKey('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDaysKey('2027-02-28', 1)).toBe('2027-03-01');
    expect(addDaysKey('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDaysKey('2028-02-29', 1)).toBe('2028-03-01');
    expect(addDaysKey('2027-01-01', -1)).toBe('2026-12-31');
  });

  it('counts whole days across month, year and leap boundaries', () => {
    expect(diffDays('2026-12-31', '2027-01-01')).toBe(1);
    expect(diffDays('2027-01-01', '2027-01-01')).toBe(0);
    expect(diffDays('2028-02-28', '2028-03-01')).toBe(2);
    expect(diffDays('2027-01-10', '2027-01-01')).toBe(-9);
  });

  it('reads date keys as local dates, never shifted by timezone', () => {
    const d = parseDayKey('2027-03-01');
    expect(d.getFullYear()).toBe(2027);
    expect(d.getMonth()).toBe(2);
    expect(d.getDate()).toBe(1);
    expect(dayKey(d)).toBe('2027-03-01');
  });

  it('finds the Monday week start from a Sunday', () => {
    expect(weekStartKey('2027-01-03')).toBe('2026-12-28');
    expect(weekStartKey('2027-01-04')).toBe('2027-01-04');
  });

  it('builds a full leap-month grid and supports Sunday-first weeks', () => {
    const feb = monthMatrix(2028, 1, 1);
    expect(feb.some((c) => c.key === '2028-02-29' && c.inMonth)).toBe(true);
    expect(feb.length % 7).toBe(0);
    const week = weekDays(new Date(2027, 0, 6), 0);
    expect(week[0].key).toBe('2027-01-03');
    expect(week[6].key).toBe('2027-01-09');
    const monWeek = weekDays(new Date(2027, 0, 6), 1);
    expect(monWeek[0].key).toBe('2027-01-04');
    expect(weekdayLabels(0)[0]).toBe('Sun');
    expect(weekdayLabels(1)[0]).toBe('Mon');
  });

  it('formats clock time and dates for both settings', () => {
    expect(formatClock(18 * 60 + 30, '24h')).toBe('18:30');
    expect(formatClock(18 * 60 + 30, '12h')).toBe('6:30 pm');
    expect(formatClock(0, '12h')).toBe('12:00 am');
    expect(formatDateKey('2027-03-05', 'dmy')).toBe('05/03/2027');
    expect(formatDateKey('2027-03-05', 'mdy')).toBe('03/05/2027');
    expect(formatDateKey('2027-03-05', 'ymd')).toBe('2027-03-05');
  });
});

describe('habit schedules', () => {
  it('daily habits respect start, end and pause dates', () => {
    const h = habit({ startDate: '2027-01-01', endDate: '2027-01-10', pausedUntil: '2027-01-03' });
    expect(isScheduledOn(h, '2026-12-31')).toBe(false);
    expect(isScheduledOn(h, '2027-01-01')).toBe(false); // paused
    expect(isScheduledOn(h, '2027-01-03')).toBe(false);
    expect(isScheduledOn(h, '2027-01-04')).toBe(true);
    expect(isScheduledOn(h, '2027-01-10')).toBe(true);
    expect(isScheduledOn(h, '2027-01-11')).toBe(false);
  });

  it('weekday habits only fall on the chosen weekdays', () => {
    const h = habit({ schedule: 'weekdays', week: [true, false, true, false, true, false, false], startDate: '2027-01-01' });
    expect(isScheduledOn(h, '2027-01-04')).toBe(true); // Monday
    expect(isScheduledOn(h, '2027-01-05')).toBe(false); // Tuesday
    expect(isScheduledOn(h, '2027-01-06')).toBe(true); // Wednesday
  });

  it('interval habits fall every N days from the start date', () => {
    const h = habit({ schedule: 'interval', intervalDays: 3, startDate: '2027-01-01' });
    expect(isScheduledOn(h, '2027-01-01')).toBe(true);
    expect(isScheduledOn(h, '2027-01-02')).toBe(false);
    expect(isScheduledOn(h, '2027-01-04')).toBe(true);
    expect(isScheduledOn(h, '2027-01-07')).toBe(true);
  });
});

describe('habit streaks and grace days', () => {
  it('forgives one missed day by default and never breaks on an open today', () => {
    const h = habit({ graceDays: 1 });
    // done 1,2, miss 3, done 4..10
    const log = doneLog('h1', ['2027-01-01', '2027-01-02', ...days('2027-01-04', 7)]);
    const s = habitStats(h, log, '2027-01-10');
    expect(s.current).toBe(9);
    expect(s.longest).toBe(9);
    expect(s.missedDays).toBe(1);
    expect(s.doneDays).toBe(9);
    expect(s.consistency).toBe(90);
  });

  it('restarts the streak on any miss when graceDays is 0', () => {
    const h = habit({ graceDays: 0 });
    const log = doneLog('h1', ['2027-01-01', '2027-01-02', ...days('2027-01-04', 7)]);
    const s = habitStats(h, log, '2027-01-10');
    expect(s.current).toBe(7);
    expect(s.longest).toBe(7);
  });

  it('breaks after two misses with one grace day, but keeps it with two grace days', () => {
    const log = doneLog('h1', ['2027-01-01', '2027-01-02', '2027-01-05', '2027-01-06']);
    const one = habitStats(habit({ graceDays: 1 }), log, '2027-01-06');
    expect(one.current).toBe(2);
    expect(one.longest).toBe(2);
    const two = habitStats(habit({ graceDays: 2 }), log, '2027-01-06');
    expect(two.current).toBe(4);
    expect(two.longest).toBe(4);
  });

  it('a planned rest day is neutral and resets the miss count', () => {
    const log = doneLog('h1', ['2027-01-01', '2027-01-04']);
    log['2027-01-03'] = { h1: { value: 0, skipped: true } };
    const s = habitStats(habit({ graceDays: 1 }), log, '2027-01-04');
    expect(s.current).toBe(2);
    expect(s.skippedDays).toBe(1);
    expect(s.missedDays).toBe(1);
  });

  it('an open today does not count as missed', () => {
    const log = doneLog('h1', ['2027-01-01', '2027-01-02', '2027-01-03']);
    const s = habitStats(habit({ graceDays: 0 }), log, '2027-01-04');
    expect(s.current).toBe(3);
    expect(s.missedDays).toBe(0);
    expect(s.scheduledDays).toBe(4);
    expect(s.consistency).toBe(75);
  });

  it('a minimum version keeps the streak while full target is counted separately', () => {
    const h = habit({ type: 'number', target: 20, minTarget: 5, graceDays: 0 });
    const log = { '2027-01-01': { h1: { value: 5 } }, '2027-01-02': { h1: { value: 5 } }, '2027-01-03': { h1: { value: 20 } } };
    const s = habitStats(h, log, '2027-01-03');
    expect(s.doneDays).toBe(3);
    expect(s.fullDays).toBe(1);
    expect(s.current).toBe(3);
  });

  it('historical edits change past stats immediately', () => {
    const h = habit({ graceDays: 0 });
    let log = doneLog('h1', days('2027-01-01', 5));
    expect(habitStats(h, log, '2027-01-05').current).toBe(5);
    log = { ...log, '2027-01-03': {} };
    delete log['2027-01-03'];
    const s = habitStats(h, log, '2027-01-05');
    expect(s.current).toBe(2);
    expect(s.missedDays).toBe(1);
  });

  it('rangeSummary counts due days, perfect days and rests', () => {
    const h = habit({ id: 'h1', graceDays: 0 });
    const log = doneLog('h1', ['2027-01-01', '2027-01-02']);
    log['2027-01-03'] = { h1: { value: 0, skipped: true } };
    const s = rangeSummary([h], log, '2027-01-01', '2027-01-05', '2027-01-05');
    expect(s.scheduled).toBe(5);
    expect(s.done).toBe(2);
    expect(s.skipped).toBe(1);
    expect(s.missed).toBe(1); // 4 Jan missed; 5 Jan is still open
    expect(s.perfectDays).toBe(3); // 1, 2 and the rest day on 3 Jan
    expect(s.consistency).toBe(40);
  });
});

describe('habit sanitising and migration', () => {
  it('fills safe defaults on old habits, including graceDays', () => {
    const h = sanitiseHabit({ id: 'old', name: 'Old habit', week: [true], streak: 4, cat: 'Life' });
    expect(h).not.toBeNull();
    expect(h!.type).toBe('binary');
    expect(h!.week).toEqual([true, false, false, false, false, false, false]);
    expect(h!.graceDays).toBe(1);
    expect(h!.schedule).toBe('weekdays');
    expect(sanitiseHabit({ id: 'x' })).toBeNull();
    expect(sanitiseHabit({ name: 'no id' })).toBeNull();
    expect(sanitiseHabit({ id: 'g', name: 'G', graceDays: 9 })!.graceDays).toBe(3);
    expect(sanitiseHabit({ id: 'g', name: 'G', graceDays: -2 })!.graceDays).toBe(0);
  });

  it('migrates this week’s legacy ticks up to today and starts the habit on Monday', () => {
    // Wednesday 6 January 2027. Legacy week is Monday-first.
    const now = new Date(2027, 0, 6, 12, 0);
    const h = habit({ id: 'h1', week: [true, true, false, true, true, false, false], startDate: undefined, schedule: 'weekdays' });
    const { habits, log } = migrateLegacyHabits([h], now);
    expect(habits[0].startDate).toBe('2027-01-04');
    expect(log['2027-01-04']?.h1?.value).toBe(1);
    expect(log['2027-01-05']?.h1?.value).toBe(1);
    expect(log['2027-01-06']).toBeUndefined(); // Wednesday was not ticked
    expect(log['2027-01-07']).toBeUndefined(); // future tick is never invented
  });
});
