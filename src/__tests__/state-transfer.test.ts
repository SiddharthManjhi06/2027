import { describe, expect, it } from 'vitest';
import { STORAGE_KEY, STATE_VERSION, normaliseState } from '../stateSchema';
import { buildBackup, csvCell, csvFor, mergeStates, parseBackup } from '../dataTransfer';
import { sanitiseLog } from '../habitLogic';
import { habit, doneLog, days, emptyState } from './helpers';

const NOW = new Date(2027, 0, 6, 12, 0); // Wednesday 6 January 2027

describe('state schema and migration', () => {
  it('upgrades a version 1 planner and keeps its data', () => {
    const base = emptyState({ goals: [] });
    const raw = {
      version: 1,
      theme: 'dark',
      intention: 'Old intention',
      tasks: [{ id: 't1', title: 'Old task', area: 'Work', minutes: 20, done: false, pinned: false }],
      habits: [{ id: 'h1', name: 'Walk', cat: 'Life', week: [true, true, false, false, false, false, false], streak: 3, detail: '' }],
      focusMinutes: 40,
      focusSessions: 2,
      focusPast: [10, 20],
      goals: [],
    };
    const state = normaliseState(raw, base, NOW);
    expect(state.version).toBe(STATE_VERSION);
    expect(state.theme).toBe('dark');
    expect(state.settings.themeMode).toBe('dark');
    expect(state.intention).toBe('Old intention');
    expect(state.tasks[0].title).toBe('Old task');
    expect(state.habits).toHaveLength(1);
    expect(state.habits[0].startDate).toBe('2027-01-04');
    expect(state.habits[0].graceDays).toBe(1);
    expect(state.habitLog['2027-01-04']?.h1?.value).toBe(1);
    expect(state.habitLog['2027-01-05']?.h1?.value).toBe(1);
    expect(state.focusLog['2027-01-06']).toEqual({ minutes: 40, sessions: 2 });
    expect(state.focusMinutes).toBe(40);
    expect(state.routines).toEqual([]);
    expect(state.journal).toEqual([]);
    expect(state.experiments).toEqual([]);
    expect(state.settings.reminders.enabled).toBe(false);
  });

  it('keeps an explicit empty habits list and an explicit empty log', () => {
    const base = emptyState({ habits: [habit()], habitLog: doneLog('h1', ['2027-01-04']) });
    const state = normaliseState({ version: 2, habits: [], habitLog: {} }, base, NOW);
    expect(state.habits).toEqual([]);
    expect(state.habitLog).toEqual({});
  });

  it('falls back to base habits only when every stored habit record is unreadable', () => {
    const base = emptyState({ habits: [habit({ id: 'base', name: 'Base habit' })] });
    const state = normaliseState({ version: 2, habits: [{ nothing: true }], habitLog: {} }, base, NOW);
    expect(state.habits.map((h) => h.id)).toEqual(['base']);
  });

  it('returns the base planner for non-object or corrupt input', () => {
    const base = emptyState({ habits: [habit()] });
    expect(normaliseState(null, base, NOW)).toBe(base);
    expect(normaliseState('nope', base, NOW)).toBe(base);
    expect(normaliseState([1, 2, 3], base, NOW)).toBe(base);
  });

  it('moves yesterday’s focus into history and starts today at zero', () => {
    const base = emptyState();
    const raw = {
      version: 2,
      habits: [],
      habitLog: {},
      focusLog: { '2027-01-05': { minutes: 50, sessions: 2 } },
      focusMinutes: 50,
      focusSessions: 2,
    };
    const state = normaliseState(raw, base, NOW);
    expect(state.focusLog['2027-01-05']).toEqual({ minutes: 50, sessions: 2 });
    expect(state.focusMinutes).toBe(0);
    expect(state.focusSessions).toBe(0);
  });

  it('sanitises broken settings and keeps valid ones', () => {
    const state = normaliseState(
      {
        version: 3,
        habits: [],
        habitLog: {},
        settings: {
          themeMode: 'neon',
          weekStart: 5,
          timeFormat: 'bogus',
          dateFormat: 'mdy',
          calendarShow: { habits: true, routines: 'yes' },
          reminders: { enabled: true, quietStart: '99:99', quietEnd: '06:30', habits: false },
        },
      },
      emptyState(),
      NOW,
    );
    expect(state.settings.themeMode).toBe('light');
    expect(state.settings.weekStart).toBe(1);
    expect(state.settings.timeFormat).toBe('24h');
    expect(state.settings.dateFormat).toBe('mdy');
    expect(state.settings.calendarShow).toEqual({ habits: true, routines: true, goals: true });
    expect(state.settings.reminders.enabled).toBe(true);
    expect(state.settings.reminders.habits).toBe(false);
    expect(state.settings.reminders.quietStart).toBe('22:00');
    expect(state.settings.reminders.quietEnd).toBe('06:30');
  });

  it('keeps only log entries for habits that exist and valid values', () => {
    const hs = [habit({ id: 'h1' })];
    const log = sanitiseLog(
      {
        '2027-01-01': { h1: { value: 1 }, ghost: { value: 1 }, bad: { value: -3 } },
        '2027-01-02': { h1: { value: 0, skipped: true } },
        'not-a-date': { h1: { value: 1 } },
      },
      hs,
    );
    expect(log['2027-01-01']).toEqual({ h1: { value: 1 } });
    expect(log['2027-01-02']).toEqual({ h1: { value: 0, skipped: true } });
    expect(log['not-a-date']).toBeUndefined();
  });

  it('sanitises goals, routines and journal on load', () => {
    const state = normaliseState(
      {
        version: 3,
        habits: [],
        habitLog: {},
        goals: [
          { id: 'g1', title: 'Keep me', category: 'Nope', month: 99, milestones: [{ id: 'm', title: 'one', done: 1 }, { bad: true }], progressMode: 'numeric', numericTarget: 12 },
          { id: 'g2' },
        ],
        routines: [{ id: 'r1', name: 'Morning', days: [true, false], steps: [{ id: 's1', title: 'Stretch', minutes: 5 }, { title: 'no id' }] }, { name: 'no id' }],
        journal: [
          { id: 'j1', date: '2027-01-05', mood: 9, tags: ['Calm', 'calm', 5], body: 'Hello' },
          { id: 'j2', date: 'nope', body: 'drop me' },
          { body: 'no id' },
        ],
        routineLog: { '2027-01-05': { r1: { done: ['s1', 'ghost'], skipped: [] }, ghostRoutine: { done: [] } } },
      },
      emptyState(),
      NOW,
    );
    expect(state.goals).toHaveLength(1);
    expect(state.goals[0].category).toBe('Life');
    expect(state.goals[0].month).toBe(11);
    expect(state.goals[0].milestones).toEqual([{ id: 'm', title: 'one', done: true }]);
    expect(state.goals[0].numericTarget).toBe(12);
    expect(state.routines).toHaveLength(1);
    expect(state.routines[0].steps).toHaveLength(1);
    expect(state.routines[0].days).toEqual([true, false, false, false, false, false, false]);
    expect(state.journal).toHaveLength(1);
    expect(state.journal[0].mood).toBeUndefined();
    expect(state.journal[0].tags).toEqual(['calm']);
    expect(state.routineLog['2027-01-05']).toEqual({ r1: { done: ['s1'], skipped: [] } });
  });
});

describe('backup, import and merge', () => {
  it('round-trips a full backup', () => {
    const state = emptyState({
      habits: [habit()],
      habitLog: doneLog('h1', days('2027-01-01', 5)),
      journal: [{ id: 'j1', date: '2027-01-05', template: 'daily', title: 'Hi', body: 'A day', tags: ['calm'], createdAt: '2027-01-05T10:00:00.000Z', updatedAt: '2027-01-05T10:00:00.000Z' }],
      routines: [{ id: 'r1', name: 'R', description: '', icon: 'sun', color: '#c97258', days: [true, true, true, true, true, true, true], steps: [{ id: 's1', title: 'One' }] }],
      routineLog: { '2027-01-05': { r1: { done: ['s1'], skipped: [], completedAt: 1 } } },
    });
    const file = JSON.stringify(buildBackup(state));
    const res = parseBackup(file, NOW);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.isBackupFile).toBe(true);
    expect(res.summary.habits).toBe(1);
    expect(res.summary.habitLogDays).toBe(5);
    expect(res.summary.journal).toBe(1);
    expect(res.summary.routines).toBe(1);
    expect(res.state.habitLog).toEqual(state.habitLog);
    expect(res.state.routineLog).toEqual(state.routineLog);
    expect(res.state.journal[0].body).toBe('A day');
  });

  it('accepts a raw saved state and reports real errors for other files', () => {
    const raw = JSON.stringify(emptyState({ habits: [habit()], habitLog: {} }));
    const rawRes = parseBackup(raw, NOW);
    expect(rawRes.ok).toBe(true);
    if (rawRes.ok) expect(rawRes.isBackupFile).toBe(false);

    expect(parseBackup('not json').ok).toBe(false);
    const wrongApp = parseBackup(JSON.stringify({ app: 'other', state: {} }), NOW);
    expect(wrongApp.ok).toBe(false);
    if (!wrongApp.ok) expect(wrongApp.error).toMatch(/not from Northlight/i);

    const newer = parseBackup(JSON.stringify({ app: 'northlight', backupVersion: 99, state: { version: 3 } }), NOW);
    expect(newer.ok).toBe(false);
    if (!newer.ok) expect(newer.error).toMatch(/newer version/i);

    const random = parseBackup(JSON.stringify({ hello: 'world' }), NOW);
    expect(random.ok).toBe(false);
  });

  it('merges by id without deleting current-only records, and deduplicates', () => {
    const current = emptyState({
      habits: [habit({ id: 'h1', name: 'Current name' }), habit({ id: 'h2', name: 'Only current' })],
      habitLog: { '2027-01-01': { h1: { value: 1 } }, '2027-01-02': { h1: { value: 1 }, h2: { value: 1 } } },
      tasks: [{ id: 't1', title: 'Current task', area: 'Work', minutes: 10, done: false, pinned: false }],
      journal: [{ id: 'j1', date: '2027-01-01', template: 'daily', title: 'Current', body: '', createdAt: 'a', updatedAt: 'a' }],
    });
    const incoming = emptyState({
      habits: [habit({ id: 'h1', name: 'Imported name' }), habit({ id: 'h3', name: 'Only import' })],
      habitLog: { '2027-01-02': { h2: { value: 0, skipped: true } }, '2027-01-03': { h3: { value: 1 } } },
      tasks: [{ id: 't2', title: 'Imported task', area: 'Home', minutes: 5, done: false, pinned: false }],
      journal: [{ id: 'j2', date: '2027-01-02', template: 'daily', title: 'Imported', body: '', createdAt: 'b', updatedAt: 'b' }],
      settings: { ...emptyState().settings, timeFormat: '12h' },
    });
    const merged = mergeStates(current, incoming);
    expect(merged.habits.map((h) => h.id).sort()).toEqual(['h1', 'h2', 'h3']);
    expect(merged.habits.find((h) => h.id === 'h1')!.name).toBe('Imported name');
    expect(merged.habits.find((h) => h.id === 'h2')!.name).toBe('Only current');
    expect(merged.habitLog['2027-01-01']?.h1?.value).toBe(1);
    expect(merged.habitLog['2027-01-02']).toEqual({ h1: { value: 1 }, h2: { value: 0, skipped: true } });
    expect(merged.habitLog['2027-01-03']?.h3?.value).toBe(1);
    expect(merged.tasks.map((t) => t.id).sort()).toEqual(['t1', 't2']);
    expect(merged.journal.map((j) => j.id).sort()).toEqual(['j1', 'j2']);
    expect(merged.settings.timeFormat).toBe('12h');
  });
});

describe('CSV export', () => {
  it('escapes commas, quotes and formula-like text', () => {
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(csvCell('+123')).toBe("'+123");
    expect(csvCell('@cmd')).toBe("'@cmd");
    expect(csvCell('-2')).toBe("'-2");
    expect(csvCell(null)).toBe('');
  });

  it('exports habits and the habit log with real states', () => {
    const state = emptyState({
      habits: [habit({ id: 'h1', name: 'Read, "deeply"', type: 'number', target: 20, unit: 'pages', minTarget: 5, time: '21:30' }), habit({ id: 'h2', name: 'Walk' })],
      habitLog: {
        '2027-01-01': { h1: { value: 20 }, h2: { value: 1 } },
        '2027-01-02': { h1: { value: 5 }, h2: { value: 0, skipped: true } },
        '2027-01-03': { h1: { value: 2 } },
      },
    });
    const habitsCsv = csvFor('habits', state, '2027-01-04');
    expect(habitsCsv.filename).toBe('northlight-habits-2027-01-04.csv');
    expect(habitsCsv.csv).toContain('"Read, ""deeply"""');
    expect(habitsCsv.csv).toContain('21:30');
    const logCsv = csvFor('habit-log', state, '2027-01-04');
    const lines = logCsv.csv.trim().split('\r\n');
    expect(lines[0]).toBe('date,habit_id,habit,value,target,state');
    expect(lines.some((l) => l.startsWith('2027-01-01,h1,') && l.endsWith(',done'))).toBe(true);
    expect(lines.some((l) => l.startsWith('2027-01-02,h1,') && l.endsWith(',minimum'))).toBe(true);
    expect(lines.some((l) => l.startsWith('2027-01-02,h2,') && l.endsWith(',rest'))).toBe(true);
    expect(lines.some((l) => l.startsWith('2027-01-03,h1,') && l.endsWith(',partial'))).toBe(true);
  });

  it('exports goals, tasks, calendar, focus and journal CSVs', () => {
    const state = emptyState({
      goals: [{ id: 'g1', title: '=HYPERLINK()', why: '', category: 'Growth', month: 2, focus: true, milestones: [{ id: 'm1', title: 'One', done: true }] }],
      tasks: [{ id: 't1', title: 'Task', area: 'Work', minutes: 30, done: true, pinned: true }],
      entries: [{ id: 'e1', title: 'Bill', kind: 'bill', date: '2027-01-08', amount: 500, paid: false }],
      focusLog: { '2027-01-08': { minutes: 25, sessions: 1 } },
      journal: [{ id: 'j1', date: '2027-01-08', template: 'daily', title: 'Private thoughts', body: 'Keep this private', tags: ['calm'], createdAt: 'a', updatedAt: 'a' }],
    });
    expect(csvFor('goals', state).csv).toContain("'=HYPERLINK()");
    expect(csvFor('goals', state).csv).toContain(',100,1,1,');
    expect(csvFor('tasks', state).csv).toContain('Task,Work,30,yes,yes');
    expect(csvFor('calendar', state).csv).toContain('e1,2027-01-08,bill,Bill,,500,no');
    expect(csvFor('focus', state).csv).toContain('2027-01-08,25,1');
    expect(csvFor('journal', state).csv).toContain('Keep this private');
  });
});

export { STORAGE_KEY };
