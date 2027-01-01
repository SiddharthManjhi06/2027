import { useEffect, useRef, useState } from 'react';
import { Icon } from '../icons';
import { usePlanner } from '../store';
import { useTodayKey } from '../hooks';
import { fmtMinutes } from '../utils';
import { Ring } from './Ring';
import { addFocusSession, focusFor, type FocusSegment } from '../focusLogic';

type ModeKind = 'focus' | 'break';

interface TimerMode {
  id: string;
  minutes: number;
  kind: ModeKind;
  label: string;
  short: string;
}

const MODES: TimerMode[] = [
  { id: 'focus25', minutes: 25, kind: 'focus', label: '25 min focus', short: '25 focus' },
  { id: 'deep50', minutes: 50, kind: 'focus', label: '50 min deep work', short: '50 deep' },
  { id: 'break5', minutes: 5, kind: 'break', label: '5 min short break', short: '5 break' },
  { id: 'break15', minutes: 15, kind: 'break', label: '15 min long break', short: '15 break' },
];

const SESSION_GOAL = 6;

export function FocusTimer() {
  const { state, update } = usePlanner();
  const todayK = useTodayKey();
  const [modeId, setModeId] = useState('focus25');
  const mode = MODES.find((m) => m.id === modeId) ?? MODES[0];
  const totalMs = mode.minutes * 60000;

  // Time is kept as banked ms + the start timestamp of the running part. Pauses push a segment.
  const [bankMs, setBankMs] = useState(0);
  const [runningSince, setRunningSince] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const segments = useRef<FocusSegment[]>([]);
  const completing = useRef(false);

  const available = [...state.tasks.filter((t) => !t.done)].sort((a, b) => Number(b.pinned) - Number(a.pinned));
  const [taskId, setTaskId] = useState(
    () => state.tasks.find((t) => t.pinned && !t.done)?.id ?? state.tasks.find((t) => !t.done)?.id ?? '',
  );
  const activeTaskId = available.some((t) => t.id === taskId) ? taskId : (available[0]?.id ?? '');

  const running = runningSince !== null;
  const elapsed = bankMs + (runningSince !== null ? Math.max(0, nowMs - runningSince) : 0);
  const liveElapsed = Math.min(totalMs, elapsed);
  const liveRemaining = Math.max(0, Math.ceil((totalMs - liveElapsed) / 1000));

  useEffect(() => {
    if (runningSince === null) return;
    const tick = () => setNowMs(Date.now());
    tick();
    const id = window.setInterval(tick, 250);
    const onVisible = () => tick();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [runningSince]);

  // Completion is detected from timestamps, never from counting down clicks.
  useEffect(() => {
    if (runningSince === null || elapsed < totalMs || completing.current) return;
    completing.current = true;
    const plannedEnd = runningSince + Math.max(0, totalMs - bankMs);
    const allSegments = [...segments.current, { start: runningSince, end: plannedEnd }];
    segments.current = [];
    setRunningSince(null);
    setBankMs(totalMs);
    setNowMs(plannedEnd);
    if (mode.kind !== 'focus') return;
    update((s) => {
      const focusLog = addFocusSession(s.focusLog, allSegments, mode.minutes, true);
      const today = focusFor(focusLog, todayK);
      return { ...s, focusLog, focusMinutes: today.minutes, focusSessions: today.sessions };
    });
  }, [runningSince, elapsed, totalMs, bankMs, mode.kind, mode.minutes, todayK, update]);

  const focusToday = focusFor(state.focusLog, todayK);
  const progress = totalMs === 0 ? 0 : (liveElapsed / totalMs) * 100;
  const finished = elapsed >= totalMs && totalMs > 0;
  const stateLabel = running ? (mode.kind === 'focus' ? 'In flow' : 'On a break') : finished ? 'Complete' : elapsed > 0 ? 'Paused' : 'Ready';
  const mm = Math.floor(liveRemaining / 60);
  const ss = liveRemaining % 60;

  const stopAndReset = () => {
    completing.current = false;
    segments.current = [];
    setRunningSince(null);
    setBankMs(0);
  };

  const chooseMode = (next: TimerMode) => {
    stopAndReset();
    setModeId(next.id);
    setNowMs(Date.now());
  };

  const startOrPause = () => {
    if (running) {
      const now = Date.now();
      const end = now;
      segments.current = [...segments.current, { start: runningSince as number, end }];
      setBankMs((b) => b + Math.max(0, end - (runningSince as number)));
      setRunningSince(null);
      setNowMs(end);
      return;
    }
    if (finished) {
      segments.current = [];
      setBankMs(0);
    }
    completing.current = false;
    const now = Date.now();
    setNowMs(now);
    setRunningSince(now);
  };

  const resetTimer = () => {
    stopAndReset();
    setNowMs(Date.now());
  };

  const sessionsDone = Math.min(SESSION_GOAL, focusToday.sessions);
  const taskLabel = available.find((t) => t.id === activeTaskId)?.title;

  return (
    <section className="card focus-card" id="focus-timer">
      <header className="card-head">
        <div className="card-head-left">
          <span className="icon-badge violet">
            <Icon name="target" size={18} />
          </span>
          <div>
            <p className="eyebrow">Focus timer</p>
            <h2 className="card-title">One thing at a time</h2>
            <p className="card-sub">
              {focusToday.sessions} of {SESSION_GOAL} sessions · {fmtMinutes(focusToday.minutes)} today
            </p>
          </div>
        </div>
      </header>

      <div className="seg focus-modes" role="radiogroup" aria-label="Timer mode">
        {MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            role="radio"
            aria-checked={modeId === m.id}
            className={modeId === m.id ? 'on' : ''}
            onClick={() => chooseMode(m)}
            title={m.label}
            aria-label={m.label}
          >
            {m.short}
          </button>
        ))}
      </div>

      <div className="timer-wrap">
        <div className="timer-ring">
          <Ring value={progress} size={166} stroke={7} color={mode.kind === 'focus' ? 'var(--accent)' : 'var(--sage)'} className="ring-lg">
            <span className="timer-center">
              <span className="timer-state">{stateLabel}</span>
              <span className="timer-time">
                {mm}:{String(ss).padStart(2, '0')}
              </span>
              <span className="timer-of">of {mode.minutes} min</span>
            </span>
          </Ring>
        </div>

        <div className="session-dots" aria-label={`${focusToday.sessions} of ${SESSION_GOAL} focus sessions done`}>
          {Array.from({ length: SESSION_GOAL }, (_, i) => (
            <i key={i} className={i < sessionsDone ? 'on' : ''} />
          ))}
        </div>

        <div className="timer-task">
          <label htmlFor="focus-task" className="mini-label">
            Working on
          </label>
          <select
            id="focus-task"
            className="select"
            value={activeTaskId}
            onChange={(e) => setTaskId(e.target.value)}
            disabled={available.length === 0}
          >
            {available.length === 0 && <option value="">All tasks are done</option>}
            {available.map((t) => (
              <option key={t.id} value={t.id}>
                {t.pinned ? '★ ' : ''}
                {t.title}
              </option>
            ))}
          </select>
          <p className="focus-task-note">
            {mode.kind === 'break'
              ? 'Breaks rest your attention. They are not added to focus totals.'
              : taskLabel
                ? `This session is linked to “${taskLabel}” in your session notes only.`
                : 'Choose a task to keep the session focused.'}
          </p>
        </div>

        <div className="timer-actions">
          <button type="button" className="btn btn-primary" onClick={startOrPause}>
            <Icon name={running ? 'pause' : 'play'} size={15} fill={running ? 'none' : 'currentColor'} />
            {running
              ? 'Pause'
              : finished
                ? 'Start again'
                : elapsed > 0
                  ? 'Resume'
                  : mode.kind === 'break'
                    ? 'Start break'
                    : 'Start session'}
          </button>
          <button type="button" className="round-btn" onClick={resetTimer} aria-label="Reset timer" title="Reset timer">
            <Icon name="reset" size={16} />
          </button>
        </div>
        <p className="focus-foot">Time is tracked with real timestamps. A session that crosses midnight is split across both local days.</p>
      </div>
    </section>
  );
}
