import { useMemo, useState, type CSSProperties, type FormEvent } from 'react';
import { Icon, type IconName } from '../icons';
import { usePlanner } from '../store';
import { useTodayKey } from '../hooks';
import type { PageKey, QuarterPlan, YearVision } from '../types';
import { Bar3D, RadarChart } from '../components/charts';
import { Ring } from '../components/Ring';
import {
  LOAD_LABELS,
  daysBetweenKeys,
  emptyMonthPlan,
  emptyQuarterPlan,
  emptyVision,
  emptyVisionMilestone,
  emptyWeekPlan,
  monthKey,
  weekKey,
  weekPlanFacts,
  weekRangeLabel,
  weekWorkload,
  lifeBalance,
  monthFacts,
  quarterFacts,
} from '../planLogic';
import { addDaysKey, habitRangeStats } from '../habitLogic';
import { fmtMinutes, formatDateKey, MONTHS, parseDayKey, uid } from '../utils';
import { goalDeadlineKey, goalHealth, goalPercent } from '../goalLogic';

export type PlanTab = 'vision' | 'life' | 'quarter' | 'month' | 'week';

const TABS: { key: PlanTab; label: string; icon: IconName }[] = [
  { key: 'vision', label: 'Year vision', icon: 'spark' },
  { key: 'life', label: 'Life areas', icon: 'target' },
  { key: 'quarter', label: 'Quarter', icon: 'calendar' },
  { key: 'month', label: 'Month', icon: 'year' },
  { key: 'week', label: 'Week', icon: 'today' },
];

const YEAR_OPTIONS = [2025, 2026, 2027, 2028, 2029, 2030];

/** A small labelled text field used across the planning forms. */
function Field({ label, value, onChange, placeholder, multiline = false, maxLength = 1000 }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; multiline?: boolean; maxLength?: number }) {
  return (
    <label className="field v4-field">
      <span>{label}</span>
      {multiline ? (
        <textarea className="textarea" rows={3} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} maxLength={maxLength} />
      ) : (
        <input className="input" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} maxLength={maxLength} />
      )}
    </label>
  );
}

function YearPicker({ year, onChange }: { year: number; onChange: (y: number) => void }) {
  return (
    <div className="yr-switch" role="group" aria-label="Plan year">
      <button type="button" className="round-btn" onClick={() => onChange(Math.max(2020, year - 1))} aria-label="Previous year">
        <Icon name="chevron" size={15} style={{ transform: 'rotate(180deg)' }} />
      </button>
      <select className="select yr-year-select" value={year} onChange={(e) => onChange(Number(e.target.value))} aria-label="Plan year">
        {[...new Set([...YEAR_OPTIONS, year])].sort((a, b) => a - b).map((y) => (
          <option key={y} value={y}>{y}</option>
        ))}
      </select>
      <button type="button" className="round-btn" onClick={() => onChange(Math.min(2035, year + 1))} aria-label="Next year">
        <Icon name="chevron" size={15} />
      </button>
    </div>
  );
}

interface PlanPageProps {
  onNavigate?: (page: PageKey) => void;
  initialTab?: PlanTab;
}

export function PlanPage({ onNavigate, initialTab = 'vision' }: PlanPageProps) {
  const { state, update } = usePlanner();
  const todayK = useTodayKey();
  const [tab, setTab] = useState<PlanTab>(initialTab);
  const planYear = state.settings.planYear ?? 2027;
  const thisYear = parseDayKey(todayK).getFullYear();
  const setPlanYear = (year: number) => update((s) => ({ ...s, settings: { ...s.settings, planYear: year } }));

  const vision = state.visions[String(planYear)] ?? emptyVision(planYear);
  const patchVision = (patch: Partial<YearVision>) =>
    update((s) => ({
      ...s,
      visions: {
        ...s.visions,
        [String(planYear)]: { ...(s.visions[String(planYear)] ?? emptyVision(planYear)), year: planYear, ...patch, updatedAt: new Date().toISOString().slice(0, 10) },
      },
    }));

  const visionDone = vision.milestones.filter((m) => m.done).length;
  const prioritiesSet = vision.priorities.filter((p) => p.trim()).length;

  return (
    <div className="page plan-page v4-plan">
      <header className="page-head">
        <div>
          <p className="page-eyebrow">
            <span className="eyebrow-rule" aria-hidden="true" /> Annual execution · Plan
          </p>
          <h1>
            Plan the year, <em>then the week.</em>
          </h1>
          <p className="page-sub">
            One connected line: year vision → life areas → goals → quarter → month → week → today. Every level uses the same data, and nothing changes without you.
          </p>
        </div>
        <div className="page-head-actions">
          <YearPicker year={planYear} onChange={setPlanYear} />
        </div>
      </header>

      <div className="in-tabs v4-plan-tabs" role="tablist" aria-label="Planning levels">
        {TABS.map((t) => (
          <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} className={`pill ${tab === t.key ? 'on' : ''}`} onClick={() => setTab(t.key)}>
            <Icon name={t.icon} size={13} /> {t.label}
          </button>
        ))}
      </div>

      {tab === 'vision' && (
        <VisionTab year={planYear} vision={vision} patch={patchVision} todayK={todayK} visionDone={visionDone} prioritiesSet={prioritiesSet} onNavigate={onNavigate} />
      )}
      {tab === 'life' && <LifeTab todayK={todayK} onNavigate={onNavigate} />}
      {tab === 'quarter' && <QuarterTab year={planYear} todayK={todayK} />}
      {tab === 'month' && <MonthTab year={planYear} todayK={todayK} initialMonth={thisYear === planYear ? parseDayKey(todayK).getMonth() : 0} />}
      {tab === 'week' && <WeekTab todayK={todayK} onNavigate={onNavigate} />}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Year vision + future-self letters                                   */
/* ------------------------------------------------------------------ */

function VisionTab({ year, vision, patch, todayK, visionDone, prioritiesSet, onNavigate }: { year: number; vision: YearVision; patch: (p: Partial<YearVision>) => void; todayK: string; visionDone: number; prioritiesSet: number; onNavigate?: (p: PageKey) => void }) {
  const { state, update } = usePlanner();
  const [milestoneTitle, setMilestoneTitle] = useState('');
  const [milestoneDate, setMilestoneDate] = useState('');
  const [letterTitle, setLetterTitle] = useState('');
  const [letterBody, setLetterBody] = useState('');
  const [letterOpen, setLetterOpen] = useState(`${year}-12-31`);
  const [letterMsg, setLetterMsg] = useState('');

  const setPriority = (i: number, value: string) => {
    const next = [...vision.priorities];
    while (next.length < 5) next.push('');
    next[i] = value;
    patch({ priorities: next.slice(0, 5) });
  };

  const addMilestone = (e: FormEvent) => {
    e.preventDefault();
    if (!milestoneTitle.trim()) return;
    patch({
      milestones: [
        ...vision.milestones,
        { ...emptyVisionMilestone(milestoneTitle.trim(), uid('vm')), date: milestoneDate || undefined },
      ],
    });
    setMilestoneTitle('');
    setMilestoneDate('');
  };
  const toggleMilestone = (id: string) => patch({ milestones: vision.milestones.map((m) => (m.id === id ? { ...m, done: !m.done } : m)) });
  const removeMilestone = (id: string) => patch({ milestones: vision.milestones.filter((m) => m.id !== id) });
  const milestonePct = vision.milestones.length === 0 ? 0 : Math.round((visionDone / vision.milestones.length) * 100);

  const addLetter = (e: FormEvent) => {
    e.preventDefault();
    if (!letterTitle.trim() || !letterBody.trim()) {
      setLetterMsg('Write a title and a few lines first.');
      return;
    }
    if (letterOpen < todayK) {
      setLetterMsg('Pick a date in the future (today or later).');
      return;
    }
    update((s) => ({
      ...s,
      letters: [...s.letters, { id: uid('letter'), title: letterTitle.trim().slice(0, 120), body: letterBody.trim().slice(0, 12000), writtenOn: todayK, openOn: letterOpen }],
    }));
    setLetterTitle('');
    setLetterBody('');
    setLetterMsg('Letter saved. It stays sealed until its open date.');
  };
  const openLetter = (id: string) => update((s) => ({ ...s, letters: s.letters.map((l) => (l.id === id ? { ...l, openedOn: l.openedOn ?? todayK } : l)) }));
  const removeLetter = (id: string) => {
    if (!window.confirm('Delete this letter? This cannot be undone.')) return;
    update((s) => ({ ...s, letters: s.letters.filter((l) => l.id !== id) }));
  };

  return (
    <div className="v4-vision">
      <section className="v4-vision-hero glass">
        <div className="v4-vision-hero-text">
          <p className="eyebrow">Year vision · {year}</p>
          <label className="v4-theme-input">
            <span className="sr-only">Annual theme or word</span>
            <input value={vision.theme} onChange={(e) => patch({ theme: e.target.value })} placeholder="One word or theme for the year" maxLength={60} />
          </label>
          <p className="v4-vision-theme-sub">{vision.statement || 'Write a short vision statement: what do you want this year to feel like and to hold?'}</p>
        </div>
        <div className="v4-vision-orbit" aria-hidden="true">
          <Ring value={milestonePct} size={128} stroke={7} color="var(--accent)" className="ring-lg v4-glow-ring">
            <span>{milestonePct}<small>%</small></span>
          </Ring>
          <p>{visionDone} of {vision.milestones.length} vision milestones</p>
          <p>{prioritiesSet} of 5 priorities set</p>
        </div>
      </section>

      <div className="v4-plan-grid">
        <section className="card v4-form-card">
          <header className="card-head compact">
            <div>
              <p className="eyebrow">The picture</p>
              <h2 className="card-title small">What does a good {year} hold?</h2>
            </div>
          </header>
          <Field label="Vision statement" value={vision.statement} onChange={(v) => patch({ statement: v })} placeholder="A year of quiet consistency: a strong body, calm money, clear writing…" multiline maxLength={2000} />
          <div className="field v4-field">
            <span>Top five annual priorities</span>
            <div className="v4-priority-list">
              {Array.from({ length: 5 }, (_, i) => (
                <div key={i} className="v4-priority-row">
                  <b>{i + 1}</b>
                  <input className="input" value={vision.priorities[i] ?? ''} onChange={(e) => setPriority(i, e.target.value)} placeholder={i === 0 ? 'The one thing that matters most' : 'Another priority'} maxLength={160} aria-label={`Priority ${i + 1}`} />
                </div>
              ))}
            </div>
          </div>
          <div className="field-row">
            <Field label="What do you want to stop doing?" value={vision.stopDoing} onChange={(v) => patch({ stopDoing: v })} placeholder="A habit or commitment to release" multiline />
            <Field label="What do you want to learn?" value={vision.learning} onChange={(v) => patch({ learning: v })} placeholder="A skill, subject or practice" multiline />
          </div>
          <div className="field-row">
            <Field label="What do you want to experience?" value={vision.experiences} onChange={(v) => patch({ experiences: v })} placeholder="Trips, moments, people, projects" multiline />
            <Field label="What makes this year a success?" value={vision.successDefinition} onChange={(v) => patch({ successDefinition: v })} placeholder="Write it as if the year is already over" multiline />
          </div>
        </section>

        <div className="v4-plan-side">
          <section className="card v4-form-card">
            <header className="card-head compact">
              <div>
                <p className="eyebrow">Milestones</p>
                <h2 className="card-title small">Moments that mark the year</h2>
              </div>
              <span className="soft-pill">{vision.milestones.length}</span>
            </header>
            {vision.milestones.length === 0 ? (
              <p className="empty-note">No year milestones yet. Add the moments you want to look back on.</p>
            ) : (
              <ul className="steps v4-vision-milestones">
                {vision.milestones.map((m) => (
                  <li key={m.id} className={`step ${m.done ? 'done' : ''}`}>
                    <button type="button" role="checkbox" aria-checked={Boolean(m.done)} className="step-check" onClick={() => toggleMilestone(m.id)} aria-label={`${m.done ? 'Mark as not done' : 'Mark as done'}: ${m.title}`}>
                      <Icon name="check" size={11} />
                    </button>
                    <span className="step-title">
                      {m.title}
                      {m.date && <em className="v4-date-tag"> · {m.date}</em>}
                    </span>
                    <button type="button" className="step-remove" onClick={() => removeMilestone(m.id)} aria-label={`Remove ${m.title}`}>
                      <Icon name="close" size={12} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <form className="step-form v4-milestone-form" onSubmit={addMilestone}>
              <input className="input" value={milestoneTitle} onChange={(e) => setMilestoneTitle(e.target.value)} placeholder="Milestone title" aria-label="New vision milestone" maxLength={140} />
              <input className="input" type="date" value={milestoneDate} onChange={(e) => setMilestoneDate(e.target.value)} aria-label="Milestone date" />
              <button type="submit" className="btn btn-ghost btn-sm" disabled={!milestoneTitle.trim()}>Add</button>
            </form>
          </section>

          <section className="card v4-form-card">
            <header className="card-head compact">
              <div>
                <p className="eyebrow">End of year</p>
                <h2 className="card-title small">Yearly reflection</h2>
                <p className="card-sub">Write it now or at the end of the year. It stays on this device.</p>
              </div>
            </header>
            <Field label={`My honest reflection on ${year}`} value={vision.reflection} onChange={(v) => patch({ reflection: v })} placeholder="What happened, what changed, what stayed?" multiline maxLength={3000} />
            {onNavigate && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => onNavigate('goals')}>
                <Icon name="goals" size={13} /> Turn priorities into goals
              </button>
            )}
          </section>

          <section className="card v4-form-card">
            <header className="card-head compact">
              <div>
                <p className="eyebrow">Future-self letters</p>
                <h2 className="card-title small">Letters that open later</h2>
                <p className="card-sub">Sealed locally until the open date. You can open one early if you wish.</p>
              </div>
              <span className="soft-pill">{state.letters.length}</span>
            </header>
            {state.letters.length === 0 ? (
              <p className="empty-note">No letters yet. Write a few lines to yourself at the end of the year.</p>
            ) : (
              <ul className="v4-letter-list">
                {[...state.letters].sort((a, b) => b.writtenOn.localeCompare(a.writtenOn)).map((l) => {
                  const opened = Boolean(l.openedOn) || l.openOn <= todayK;
                  return (
                    <li key={l.id} className={`v4-letter ${opened ? 'open' : 'sealed'}`}>
                      <div className="v4-letter-head">
                        <span className="v4-letter-icon"><Icon name={opened ? 'book' : 'gift'} size={15} /></span>
                        <div>
                          <strong>{l.title}</strong>
                          <em>Written {l.writtenOn} · opens {l.openOn}</em>
                        </div>
                        <button type="button" className="ghost-btn" onClick={() => removeLetter(l.id)} aria-label={`Delete letter ${l.title}`}>
                          <Icon name="trash" size={14} />
                        </button>
                      </div>
                      {opened ? (
                        <p className="v4-letter-body">{l.body}</p>
                      ) : (
                        <div className="v4-letter-sealed">
                          <p><Icon name="moon" size={13} /> Sealed until {formatDateKey(l.openOn)}. {daysBetweenKeys(todayK, l.openOn)} days to go.</p>
                          <button type="button" className="btn btn-ghost btn-sm" onClick={() => openLetter(l.id)}>Open now</button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            <form className="v4-letter-form" onSubmit={addLetter}>
              <div className="field-row">
                <Field label="Title" value={letterTitle} onChange={setLetterTitle} placeholder="To myself at the end of the year" maxLength={120} />
                <label className="field v4-field">
                  <span>Open on</span>
                  <input className="input" type="date" value={letterOpen} min={todayK} onChange={(e) => setLetterOpen(e.target.value)} />
                </label>
              </div>
              <Field label="Letter" value={letterBody} onChange={setLetterBody} placeholder="What do you want future-you to remember?" multiline maxLength={12000} />
              {letterMsg && <p className="field-hint" role="status">{letterMsg}</p>}
              <button type="submit" className="btn btn-primary btn-sm" disabled={!letterTitle.trim() || !letterBody.trim()}>
                <Icon name="plus" size={13} /> Seal letter
              </button>
            </form>
          </section>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Life areas                                                          */
/* ------------------------------------------------------------------ */

const AREA_COLORS = ['#c97258', '#ad6245', '#b38a3c', '#5e8f7a', '#7f9275', '#54749b', '#8370ad', '#bf6a84', '#71858f', '#4a8d8c'];

function LifeTab({ todayK, onNavigate }: { todayK: string; onNavigate?: (p: PageKey) => void }) {
  const { state, update } = usePlanner();
  const [newName, setNewName] = useState('');
  const [msg, setMsg] = useState('');
  const summary = useMemo(() => lifeBalance(state.lifeAreas, state.lifeHistory), [state.lifeAreas, state.lifeHistory]);
  const areas = state.lifeAreas;

  const patchArea = (id: string, patch: Partial<(typeof areas)[number]>) =>
    update((s) => ({ ...s, lifeAreas: s.lifeAreas.map((a) => (a.id === id ? { ...a, ...patch } : a)) }));

  const addArea = (e: FormEvent) => {
    e.preventDefault();
    const name = newName.trim();
    if (!name) return;
    if (areas.some((a) => a.name.toLowerCase() === name.toLowerCase())) {
      setMsg('That life area already exists.');
      return;
    }
    if (areas.length >= 12) {
      setMsg('Twelve life areas is the limit. Remove one first.');
      return;
    }
    update((s) => ({
      ...s,
      lifeAreas: [...s.lifeAreas, { id: uid('area'), name: name.slice(0, 40), color: AREA_COLORS[s.lifeAreas.length % AREA_COLORS.length], rating: 5, target: 7 }],
    }));
    setNewName('');
    setMsg('');
  };

  const removeArea = (id: string) => {
    if (areas.length <= 3) {
      setMsg('Keep at least three life areas for a useful wheel.');
      return;
    }
    const name = areas.find((a) => a.id === id)?.name ?? 'this area';
    if (!window.confirm(`Remove “${name}” from the wheel? Goals stay as they are.`)) return;
    update((s) => ({ ...s, lifeAreas: s.lifeAreas.filter((a) => a.id !== id) }));
  };

  const saveSnapshot = () => {
    const ratings = Object.fromEntries(areas.map((a) => [a.id, a.rating]));
    update((s) => ({
      ...s,
      lifeHistory: [...s.lifeHistory.filter((h) => h.date !== todayK), { date: todayK, ratings }].sort((a, b) => a.date.localeCompare(b.date)).slice(-120),
    }));
    setMsg('Snapshot saved for today. Come back next month to see the change.');
  };

  const goalsForArea = (id: string) => state.goals.filter((g) => !g.archived && g.lifeAreaId === id);
  const axes = areas.map((a) => ({
    label: a.name,
    value: a.rating,
    target: a.target,
    color: a.color,
    detail: `${goalsForArea(a.id).length} linked ${goalsForArea(a.id).length === 1 ? 'goal' : 'goals'}${summary.rows.find((r) => r.area.id === a.id)?.change != null ? ` · change ${(summary.rows.find((r) => r.area.id === a.id)?.change ?? 0) >= 0 ? '+' : ''}${summary.rows.find((r) => r.area.id === a.id)?.change}` : ''}`,
  }));

  return (
    <div className="v4-life">
      <div className="v4-life-top">
        <section className="card v4-radar-card glass">
          <header className="card-head compact">
            <div>
              <p className="eyebrow">Life balance wheel</p>
              <h2 className="card-title small">How each area feels now</h2>
              <p className="card-sub">Rate each area from 0 to 10. The dashed line is where you want it to be.</p>
            </div>
          </header>
          {axes.length >= 3 ? (
            <RadarChart axes={axes} max={10} ariaLabel={`Life balance wheel with ${axes.length} areas. ${axes.map((a) => `${a.label} ${a.value} of 10`).join(', ')}.`} />
          ) : (
            <p className="empty-note">Add at least three life areas to see the wheel.</p>
          )}
        </section>

        <div className="v4-life-side">
          <section className="card v4-form-card">
            <p className="eyebrow">Balance summary</p>
            <div className="v4-balance-score">
              <Ring value={summary.balanceScore} size={96} stroke={7} color="var(--accent)" className="v4-glow-ring">
                <span>{summary.balanceScore}<small>%</small></span>
              </Ring>
              <div>
                <h3>{summary.balanceScore >= 80 ? 'Well balanced' : summary.balanceScore >= 60 ? 'Somewhat uneven' : 'Very uneven'}</h3>
                <p className="card-sub">Balance score: 100 means every area is rated the same. It says nothing about how high the ratings are.</p>
              </div>
            </div>
            <dl className="v4-dim-facts">
              <div><dt>Average rating</dt><dd>{summary.average} / 10</dd></div>
              <div><dt>Lowest area</dt><dd>{summary.lowest ? `${summary.lowest.name} (${summary.lowest.rating})` : '—'}</dd></div>
              <div><dt>Biggest gap to target</dt><dd>{summary.biggestGap && summary.biggestGap.gap > 0 ? `${summary.biggestGap.area.name} (+${summary.biggestGap.gap})` : 'None'}</dd></div>
              <div><dt>Snapshots saved</dt><dd>{state.lifeHistory.length}</dd></div>
            </dl>
            <button type="button" className="btn btn-ghost btn-sm" onClick={saveSnapshot}>
              <Icon name="check" size={13} /> Save snapshot for today
            </button>
            {msg && <p className="field-hint" role="status">{msg}</p>}
          </section>

          <section className="card v4-form-card">
            <header className="card-head compact">
              <div>
                <p className="eyebrow">Areas</p>
                <h2 className="card-title small">Add or change areas</h2>
              </div>
            </header>
            <form className="v4-area-add" onSubmit={addArea}>
              <input className="input" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="New life area, e.g. Creativity" aria-label="New life area name" maxLength={40} />
              <button type="submit" className="btn btn-ghost btn-sm" disabled={!newName.trim()}><Icon name="plus" size={13} /> Add</button>
            </form>
          </section>
        </div>
      </div>

      <section className="card v4-area-card">
        <header className="card-head compact">
          <div>
            <p className="eyebrow">Rate and set targets</p>
            <h2 className="card-title small">Where you are, and where you want to be</h2>
            <p className="card-sub">Life areas are not equally important to everyone. Targets are yours to set.</p>
          </div>
        </header>
        <div className="v4-area-list">
          {areas.map((a) => {
            const linked = goalsForArea(a.id);
            const row = summary.rows.find((r) => r.area.id === a.id);
            return (
              <article key={a.id} className="v4-area-row" style={{ '--area': a.color } as CSSProperties}>
                <div className="v4-area-name">
                  <i aria-hidden="true" />
                  <strong>{a.name}</strong>
                  <span>{linked.length} {linked.length === 1 ? 'goal' : 'goals'}</span>
                  {row?.change != null && row.change !== 0 && <em className={row.change > 0 ? 'up' : 'down'}>{row.change > 0 ? '+' : ''}{row.change} since first snapshot</em>}
                </div>
                <label className="v4-area-slider">
                  <span>Now <b>{a.rating}</b></span>
                  <input type="range" min="0" max="10" step="1" value={a.rating} onChange={(e) => patchArea(a.id, { rating: Number(e.target.value) })} aria-label={`Current rating for ${a.name}`} />
                </label>
                <label className="v4-area-slider target">
                  <span>Target <b>{a.target}</b></span>
                  <input type="range" min="0" max="10" step="1" value={a.target} onChange={(e) => patchArea(a.id, { target: Number(e.target.value) })} aria-label={`Target rating for ${a.name}`} />
                </label>
                <div className="v4-area-actions">
                  {onNavigate && (
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => onNavigate('goals')}>Goals</button>
                  )}
                  <button type="button" className="ghost-btn" onClick={() => removeArea(a.id)} aria-label={`Remove life area ${a.name}`}>
                    <Icon name="trash" size={14} />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {state.lifeHistory.length > 1 && (
        <section className="card v4-form-card">
          <header className="card-head compact">
            <div>
              <p className="eyebrow">History</p>
              <h2 className="card-title small">How the wheel changed</h2>
              <p className="card-sub">Each snapshot is the rating you saved on that day.</p>
            </div>
          </header>
          <div className="v4-history-list">
            {state.lifeHistory.slice(-8).reverse().map((h) => {
              const vals = areas.map((a) => h.ratings[a.id]).filter((v) => typeof v === 'number') as number[];
              const avg = vals.length > 0 ? Math.round((vals.reduce((n, v) => n + v, 0) / vals.length) * 10) / 10 : 0;
              return (
                <div key={h.date} className="v4-history-row">
                  <strong>{formatDateKey(h.date)}</strong>
                  <span>Average {avg} / 10 across {vals.length} areas</span>
                  <div className="v4-history-dots" aria-hidden="true">
                    {areas.map((a) => (
                      <i key={a.id} style={{ background: a.color, opacity: 0.25 + (h.ratings[a.id] ?? 0) / 13 }} title={`${a.name}: ${h.ratings[a.id] ?? '—'}`} />
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Quarter planning                                                    */
/* ------------------------------------------------------------------ */

function QuarterTab({ year, todayK }: { year: number; todayK: string }) {
  const { state, update } = usePlanner();
  const today = parseDayKey(todayK);
  const currentQ = today.getFullYear() === year ? Math.floor(today.getMonth() / 3) : todayK < `${year}-01-01` ? 0 : 3;
  const [quarter, setQuarter] = useState(currentQ);
  const plans = state.quarterPlans[String(year)] ?? [0, 1, 2, 3].map((q) => emptyQuarterPlan(q));
  const plan: QuarterPlan = plans[quarter] ?? emptyQuarterPlan(quarter);
  const facts = useMemo(() => quarterFacts(state, year, quarter, todayK), [state, year, quarter, todayK]);

  const patchPlan = (patch: Partial<QuarterPlan>) =>
    update((s) => {
      const cur = s.quarterPlans[String(year)] ?? [0, 1, 2, 3].map((q) => emptyQuarterPlan(q));
      const next = [0, 1, 2, 3].map((q) => (q === quarter ? { ...(cur[q] ?? emptyQuarterPlan(q)), ...patch, quarter: q } : cur[q] ?? emptyQuarterPlan(q)));
      return { ...s, quarterPlans: { ...s.quarterPlans, [String(year)]: next } };
    });

  const setPriority = (i: number, value: string) => {
    const next = [...(plan.priorities ?? [])];
    while (next.length < 3) next.push('');
    next[i] = value;
    patchPlan({ priorities: next.slice(0, 3) });
  };
  const toggleHabit = (id: string) => patchPlan({ habitIds: plan.habitIds.includes(id) ? plan.habitIds.filter((x) => x !== id) : [...plan.habitIds, id] });

  const qStart = facts.startKey;
  const qProgress = qStart > todayK ? 0 : facts.endKey < todayK ? 100 : Math.round((daysBetweenKeys(qStart, todayK) / Math.max(1, daysBetweenKeys(qStart, facts.endKey))) * 100);
  const habitRateFor = (h: (typeof state.habits)[number]) => habitRangeStats(h, state.habitLog, facts.startKey, facts.endKey, todayK);
  const focusActualPct = plan.expectedHours && plan.expectedHours > 0 ? Math.min(200, Math.round((facts.focusMinutes / 60 / plan.expectedHours) * 100)) : null;

  return (
    <div className="v4-quarter">
      <div className="v4-subnav">
        <div className="in-period-btns" role="group" aria-label="Quarter">
          {[0, 1, 2, 3].map((q) => (
            <button key={q} type="button" className={`pill ${quarter === q ? 'on' : ''}`} aria-pressed={quarter === q} onClick={() => setQuarter(q)}>
              Q{q + 1} {year}
            </button>
          ))}
        </div>
        <span className="soft-pill">{facts.startKey} → {facts.endKey}</span>
      </div>

      <div className="v4-quarter-hero glass">
        <div>
          <p className="eyebrow">Quarter progress</p>
          <h2 className="v4-big-num">{qProgress}<small>%</small></h2>
          <p className="card-sub">{qStart > todayK ? 'This quarter has not started yet.' : facts.endKey < todayK ? 'This quarter is complete.' : `${daysBetweenKeys(todayK, facts.endKey)} days left in Q${quarter + 1}.`}</p>
        </div>
        <div className="v4-quarter-meter">
          <Bar3D value={qProgress} label={`Q${quarter + 1} time elapsed`} />
          <div className="v4-quarter-facts">
            <div><span>Habits in focus</span><strong>{facts.habitRate}%</strong><em>{facts.habitScheduled} due habit-days</em></div>
            <div><span>Focus time</span><strong>{fmtMinutes(facts.focusMinutes)}</strong><em>{facts.focusSessions} sessions</em></div>
            <div><span>Goals closing this quarter</span><strong>{facts.goals.length}</strong><em>{(facts.goals[0]?.pct ?? 0) >= 100 ? 'one done' : 'see list'}</em></div>
            <div><span>Journal entries</span><strong>{facts.journalEntries}</strong><em>this quarter</em></div>
          </div>
        </div>
      </div>

      <div className="v4-plan-grid">
        <section className="card v4-form-card">
          <header className="card-head compact">
            <div>
              <p className="eyebrow">Quarterly plan</p>
              <h2 className="card-title small">Three major priorities for Q{quarter + 1}</h2>
              <p className="card-sub">Pick the few things that would make this quarter count.</p>
            </div>
          </header>
          <div className="v4-priority-list">
            {Array.from({ length: 3 }, (_, i) => (
              <div key={i} className="v4-priority-row">
                <b>{i + 1}</b>
                <input className="input" value={plan.priorities?.[i] ?? ''} onChange={(e) => setPriority(i, e.target.value)} placeholder={i === 0 ? 'The most important outcome' : 'Another priority'} maxLength={160} aria-label={`Quarter priority ${i + 1}`} />
              </div>
            ))}
          </div>

          <div className="field v4-field">
            <span>Habit focus for this quarter</span>
            {state.habits.filter((h) => !h.archived).length === 0 ? (
              <p className="empty-note">No active habits yet. Add habits on the Habits page.</p>
            ) : (
              <div className="v4-chip-row">
                {state.habits.filter((h) => !h.archived).map((h) => (
                  <button key={h.id} type="button" className={`pill ${plan.habitIds.includes(h.id) ? 'on' : ''}`} aria-pressed={plan.habitIds.includes(h.id)} onClick={() => toggleHabit(h.id)}>
                    {h.name}
                  </button>
                ))}
              </div>
            )}
          </div>

          <label className="field v4-field">
            <span>Expected workload for the quarter (hours of focus, optional)</span>
            <input
              className="input"
              type="number"
              min="0"
              step="1"
              value={plan.expectedHours ?? ''}
              onChange={(e) => patchPlan({ expectedHours: e.target.value === '' ? undefined : Math.max(0, Number(e.target.value)) })}
              placeholder="e.g. 120"
            />
          </label>
          {plan.expectedHours && plan.expectedHours > 0 && (
            <p className="field-hint">
              Planned vs actual: {fmtMinutes(facts.focusMinutes)} of focus logged in this quarter = {focusActualPct}% of the {plan.expectedHours} h plan. Only focus timer minutes count here.
            </p>
          )}

          <div className="v4-review-block">
            <p className="eyebrow">Quarter review</p>
            <Field label="What went well?" value={plan.review.wentWell} onChange={(v) => patchPlan({ review: { ...plan.review, wentWell: v } })} multiline maxLength={1500} />
            <Field label="Lessons learned" value={plan.review.lessons} onChange={(v) => patchPlan({ review: { ...plan.review, lessons: v } })} multiline maxLength={1500} />
            <Field label="What will change next quarter?" value={plan.review.change} onChange={(v) => patchPlan({ review: { ...plan.review, change: v } })} multiline maxLength={1500} />
          </div>
        </section>

        <div className="v4-plan-side">
          <section className="card v4-form-card">
            <header className="card-head compact">
              <div>
                <p className="eyebrow">Quarterly milestones</p>
                <h2 className="card-title small">Goals that close in Q{quarter + 1}</h2>
                <p className="card-sub">From your Goals page, by deadline.</p>
              </div>
            </header>
            {facts.goals.length === 0 ? (
              <p className="empty-note">No active goals have a deadline in this quarter.</p>
            ) : (
              <ul className="v4-mini-goals">
                {facts.goals.map(({ goal, pct, health }) => (
                  <li key={goal.id}>
                    <div className="v4-mini-goal-row">
                      <Ring value={pct} size={42} stroke={6} color="var(--accent)"><span>{pct}%</span></Ring>
                      <div>
                        <strong>{goal.title}</strong>
                        <em>{health} · due {goalDeadlineKey(goal)}</em>
                      </div>
                    </div>
                    <Bar3D value={pct} label={`${goal.title} progress`} />
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="card v4-form-card">
            <header className="card-head compact">
              <div>
                <p className="eyebrow">Habit focus</p>
                <h2 className="card-title small">Consistency in Q{quarter + 1}</h2>
              </div>
            </header>
            {plan.habitIds.length === 0 ? (
              <p className="empty-note">Pick habits above to follow their consistency here.</p>
            ) : (
              <div className="in-hbars">
                {plan.habitIds.map((id) => {
                  const h = state.habits.find((x) => x.id === id);
                  if (!h) return null;
                  const s = habitRateFor(h);
                  return (
                    <div key={id} className="in-hrow">
                      <span className="in-hlabel">{h.name}</span>
                      <div className="in-htrack"><i style={{ width: `${Math.max(2, s.consistency)}%` }} /></div>
                      <span className="in-hval">{s.scheduled > 0 ? `${s.consistency}%` : '—'}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Month planning                                                      */
/* ------------------------------------------------------------------ */

function MonthTab({ year, todayK, initialMonth }: { year: number; todayK: string; initialMonth: number }) {
  const { state, update } = usePlanner();
  const [month, setMonth] = useState(initialMonth);
  const key = monthKey(year, month);
  const plan = state.monthPlans[key] ?? emptyMonthPlan();
  const facts = useMemo(() => monthFacts(state, year, month, todayK), [state, year, month, todayK]);
  const [targetGoal, setTargetGoal] = useState('');
  const [targetValue, setTargetValue] = useState('');
  const [targetNote, setTargetNote] = useState('');
  const [tMsg, setTMsg] = useState('');

  const patchPlan = (patch: Partial<typeof plan>) =>
    update((s) => ({ ...s, monthPlans: { ...s.monthPlans, [key]: { ...(s.monthPlans[key] ?? emptyMonthPlan()), ...patch } } }));

  const setPriority = (i: number, value: string) => {
    const next = [...(plan.priorities ?? [])];
    while (next.length < 3) next.push('');
    next[i] = value;
    patchPlan({ priorities: next.slice(0, 3) });
  };
  const toggleHabit = (id: string) => patchPlan({ habitIds: plan.habitIds.includes(id) ? plan.habitIds.filter((x) => x !== id) : [...plan.habitIds, id] });

  const addTarget = (e: FormEvent) => {
    e.preventDefault();
    const g = state.goals.find((x) => x.id === targetGoal);
    const v = Number(targetValue);
    if (!g || !Number.isFinite(v) || v <= 0) {
      setTMsg('Pick a goal and a target above 0.');
      return;
    }
    if (plan.targets.some((t) => t.goalId === g.id)) {
      setTMsg('This goal already has a monthly target. Remove it first to change it.');
      return;
    }
    patchPlan({ targets: [...plan.targets, { goalId: g.id, targetValue: Math.round(v * 100) / 100, note: targetNote.trim() || undefined }] });
    setTargetGoal('');
    setTargetValue('');
    setTargetNote('');
    setTMsg('');
  };
  const removeTarget = (goalId: string) => patchPlan({ targets: plan.targets.filter((t) => t.goalId !== goalId) });

  const activeGoals = state.goals.filter((g) => !g.archived);
  const monthLabel = `${MONTHS[month]} ${year}`;
  const deltaRate = facts.habitScheduled > 0 || facts.prevHabitRate > 0 ? facts.habitRate - facts.prevHabitRate : null;

  return (
    <div className="v4-month">
      <div className="v4-subnav">
        <div className="in-period-btns v4-months" role="group" aria-label="Month">
          {MONTHS.map((m, i) => (
            <button key={m} type="button" className={`pill ${month === i ? 'on' : ''}`} aria-pressed={month === i} onClick={() => setMonth(i)}>
              {m.slice(0, 3)}
            </button>
          ))}
        </div>
        <span className="soft-pill">{facts.startKey} → {facts.endKey}</span>
      </div>

      <div className="v4-month-facts">
        <article className="v4-stat glass">
          <p className="eyebrow">Habits</p>
          <h3>{facts.habitScheduled > 0 ? `${facts.habitRate}%` : '—'}</h3>
          <p>{facts.habitScheduled > 0 ? `${facts.habitDone} of ${facts.habitScheduled} check-ins` : 'No scheduled days yet'}{deltaRate != null ? ` · ${deltaRate >= 0 ? '+' : ''}${deltaRate} pts vs last month` : ''}</p>
        </article>
        <article className="v4-stat glass">
          <p className="eyebrow">Focus</p>
          <h3>{fmtMinutes(facts.focusMinutes)}</h3>
          <p>{facts.focusSessions} {facts.focusSessions === 1 ? 'session' : 'sessions'} this month</p>
        </article>
        <article className="v4-stat glass">
          <p className="eyebrow">Goals closing</p>
          <h3>{facts.goalsClosing.length}</h3>
          <p>{facts.goalsClosing.length === 0 ? 'No deadlines this month' : facts.goalsClosing.map((g) => g.title).join(', ')}</p>
        </article>
        <article className="v4-stat glass">
          <p className="eyebrow">Journal</p>
          <h3>{facts.journalEntries}</h3>
          <p>{facts.journalEntries === 1 ? 'entry' : 'entries'} in {monthLabel}</p>
        </article>
      </div>

      <div className="v4-plan-grid">
        <section className="card v4-form-card">
          <header className="card-head compact">
            <div>
              <p className="eyebrow">Monthly plan · {monthLabel}</p>
              <h2 className="card-title small">Choose what this month is for</h2>
            </div>
          </header>
          <div className="v4-priority-list">
            {Array.from({ length: 3 }, (_, i) => (
              <div key={i} className="v4-priority-row">
                <b>{i + 1}</b>
                <input className="input" value={plan.priorities?.[i] ?? ''} onChange={(e) => setPriority(i, e.target.value)} placeholder={i === 0 ? 'Most important focus' : 'Another priority'} maxLength={160} aria-label={`Month priority ${i + 1}`} />
              </div>
            ))}
          </div>

          <div className="field v4-field">
            <span>Measurable targets from your goals</span>
            {plan.targets.length === 0 ? (
              <p className="empty-note">No targets yet. Pick a numeric goal and set what this month should add.</p>
            ) : (
              <ul className="v4-target-list">
                {plan.targets.map((t) => {
                  const res = facts.targetResults.find((r) => r.goal.id === t.goalId);
                  const goal = res?.goal ?? state.goals.find((g) => g.id === t.goalId);
                  if (!goal) return null;
                  const actual = res?.actual ?? null;
                  return (
                    <li key={t.goalId}>
                      <div>
                        <strong>{goal.title}</strong>
                        <em>
                          Planned {t.targetValue} {goal.numericUnit ?? ''}
                          {goal.progressMode === 'numeric'
                            ? actual == null
                              ? ' · no progress logged in this month yet'
                              : ` · actual ${actual >= 0 ? '+' : ''}${actual} ${goal.numericUnit ?? ''} (${actual >= t.targetValue ? 'met' : 'not met'})`
                            : ' · progress is tracked outside numeric updates'}
                          {t.note ? ` · ${t.note}` : ''}
                        </em>
                      </div>
                      <button type="button" className="ghost-btn" onClick={() => removeTarget(t.goalId)} aria-label={`Remove target for ${goal.title}`}>
                        <Icon name="close" size={13} />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <form className="v4-target-form" onSubmit={addTarget}>
            <label className="field v4-field">
              <span>Goal</span>
              <select className="select" value={targetGoal} onChange={(e) => setTargetGoal(e.target.value)} aria-label="Goal for monthly target">
                <option value="">Choose a goal…</option>
                {activeGoals.map((g) => (
                  <option key={g.id} value={g.id}>{g.title}{g.progressMode === 'numeric' ? ` (${g.numericUnit ?? 'units'})` : ''}</option>
                ))}
              </select>
            </label>
            <label className="field v4-field">
              <span>Target this month</span>
              <input className="input" type="number" min="0" step="any" value={targetValue} onChange={(e) => setTargetValue(e.target.value)} placeholder="e.g. 2" aria-label="Monthly target value" />
            </label>
            <label className="field v4-field">
              <span>Note (optional)</span>
              <input className="input" value={targetNote} onChange={(e) => setTargetNote(e.target.value)} placeholder="Two books in January" aria-label="Monthly target note" maxLength={200} />
            </label>
            <button type="submit" className="btn btn-ghost btn-sm" disabled={!targetGoal || !targetValue}><Icon name="plus" size={13} /> Add target</button>
          </form>
          {tMsg && <p className="field-hint" role="status">{tMsg}</p>}

          <div className="field v4-field">
            <span>Habits to focus on</span>
            <div className="v4-chip-row">
              {state.habits.filter((h) => !h.archived).map((h) => (
                <button key={h.id} type="button" className={`pill ${plan.habitIds.includes(h.id) ? 'on' : ''}`} aria-pressed={plan.habitIds.includes(h.id)} onClick={() => toggleHabit(h.id)}>
                  {h.name}
                </button>
              ))}
            </div>
          </div>

          <div className="field-row">
            <Field label="Constraints or risks this month" value={plan.constraints} onChange={(v) => patchPlan({ constraints: v })} placeholder="Travel, busy work weeks, low-energy days…" multiline maxLength={1000} />
            <Field label="Important events" value={plan.events} onChange={(v) => patchPlan({ events: v })} placeholder="Trips, birthdays, deadlines, appointments" multiline maxLength={1000} />
          </div>

          <div className="v4-review-block">
            <p className="eyebrow">Month-end review</p>
            <Field label="What went well?" value={plan.review.wentWell} onChange={(v) => patchPlan({ review: { ...plan.review, wentWell: v } })} multiline maxLength={1500} />
            <Field label="Which priorities were neglected?" value={plan.review.neglected} onChange={(v) => patchPlan({ review: { ...plan.review, neglected: v } })} multiline maxLength={1500} />
            <Field label="What will you adjust?" value={plan.review.change} onChange={(v) => patchPlan({ review: { ...plan.review, change: v } })} multiline maxLength={1500} />
          </div>
        </section>

        <div className="v4-plan-side">
          <section className="card v4-form-card">
            <header className="card-head compact">
              <div>
                <p className="eyebrow">Planned vs actual</p>
                <h2 className="card-title small">How {monthLabel} is going</h2>
              </div>
            </header>
            <dl className="v4-dim-facts">
              <div><dt>Habit consistency</dt><dd>{facts.habitScheduled > 0 ? `${facts.habitRate}%` : '—'} <small>vs {facts.prevHabitRate}% last month</small></dd></div>
              <div><dt>Targets met</dt><dd>{facts.targetResults.filter((r) => r.ok === true).length} of {facts.targetResults.length} <small>{facts.targetResults.some((r) => r.ok === null) ? '(some not measured yet)' : ''}</small></dd></div>
              <div><dt>Focus time</dt><dd>{fmtMinutes(facts.focusMinutes)}</dd></div>
              <div><dt>Goals with a deadline</dt><dd>{facts.goalsClosing.length}</dd></div>
            </dl>
            {plan.habitIds.length > 0 && (
              <>
                <p className="mini-label">Habits in focus</p>
                <div className="in-hbars">
                  {plan.habitIds.map((id) => {
                    const h = state.habits.find((x) => x.id === id);
                    if (!h) return null;
                    const s = habitRangeStats(h, state.habitLog, facts.startKey, facts.endKey, todayK);
                    return (
                      <div key={id} className="in-hrow">
                        <span className="in-hlabel">{h.name}</span>
                        <div className="in-htrack"><i style={{ width: `${Math.max(2, s.consistency)}%` }} /></div>
                        <span className="in-hval">{s.scheduled > 0 ? `${s.consistency}%` : '—'}</span>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </section>
          {facts.goalsClosing.length > 0 && (
            <section className="card v4-form-card">
              <p className="eyebrow">Goals closing this month</p>
              <ul className="v4-mini-goals">
                {facts.goalsClosing.map((g) => {
                  const pct = goalPercent(g, state.habits, state.habitLog, todayK);
                  const health = goalHealth(g, state.habits, state.habitLog, todayK).label;
                  return (
                    <li key={g.id}>
                      <div className="v4-mini-goal-row">
                        <Ring value={pct} size={40} stroke={6} color="var(--accent)"><span>{pct}%</span></Ring>
                        <div>
                          <strong>{g.title}</strong>
                          <em>{health} · due {goalDeadlineKey(g)}</em>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Week planning                                                       */
/* ------------------------------------------------------------------ */

function WeekTab({ todayK, onNavigate }: { todayK: string; onNavigate?: (p: PageKey) => void }) {
  const { state, update } = usePlanner();
  const weekStart = (state.settings.weekStart === 0 ? 0 : 1) as 0 | 1;
  const thisWeek = weekKey(todayK, weekStart);
  const [weekSt, setWeekSt] = useState(thisWeek);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskMinutes, setTaskMinutes] = useState('30');
  const [taskDay, setTaskDay] = useState(addDaysKey(weekSt, 0));
  const [taskGoal, setTaskGoal] = useState('');
  const plan = state.weekPlans[weekSt] ?? emptyWeekPlan();
  const facts = useMemo(() => weekPlanFacts(state, weekSt, todayK), [state, weekSt, todayK]);
  const workload = useMemo(() => weekWorkload(state, weekSt), [state, weekSt]);

  const patchPlan = (patch: Partial<typeof plan>) =>
    update((s) => ({ ...s, weekPlans: { ...s.weekPlans, [weekSt]: { ...(s.weekPlans[weekSt] ?? emptyWeekPlan()), ...patch } } }));

  const setTop = (i: number, value: string) => {
    const next = [...(plan.topThree ?? [])];
    while (next.length < 3) next.push('');
    next[i] = value;
    patchPlan({ topThree: next.slice(0, 3) });
  };

  const moveWeek = (delta: number) => {
    const next = addDaysKey(weekSt, delta * 7);
    setWeekSt(next);
    setTaskDay(addDaysKey(next, 0));
  };

  const moveTask = (id: string) => {
    const target = weekSt <= todayK ? todayK : weekSt;
    update((s) => ({ ...s, tasks: s.tasks.map((t) => (t.id === id ? { ...t, dueDate: target, movedCount: (t.movedCount ?? 0) + 1 } : t)) }));
  };
  const cancelTask = (id: string) => update((s) => ({ ...s, tasks: s.tasks.map((t) => (t.id === id ? { ...t, cancelled: true } : t)) }));

  const addPlannedTask = (e: FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim()) return;
    const minutes = Math.max(5, Math.min(480, Number(taskMinutes) || 30));
    const goal = state.goals.find((g) => g.id === taskGoal);
    update((s) => ({
      ...s,
      tasks: [
        ...s.tasks,
        {
          id: uid('t'),
          title: taskTitle.trim(),
          area: goal?.category ?? 'Life',
          minutes,
          done: false,
          pinned: false,
          dueDate: taskDay,
          goalId: goal?.id,
          energy: minutes >= 60 ? 'high' : minutes >= 30 ? 'medium' : 'low',
        },
      ],
    }));
    setTaskTitle('');
  };

  const isThisWeek = weekSt === thisWeek;
  const weekPassed = addDaysKey(weekSt, 6) < todayK;
  const dayOptions = Array.from({ length: 7 }, (_, i) => addDaysKey(weekSt, i));

  return (
    <div className="v4-week">
      <div className="v4-subnav">
        <div className="yr-switch" role="group" aria-label="Choose week">
          <button type="button" className="round-btn" onClick={() => moveWeek(-1)} aria-label="Previous week"><Icon name="chevron" size={15} style={{ transform: 'rotate(180deg)' }} /></button>
          <span className="soft-pill v4-week-label">{weekRangeLabel(weekSt, state.settings.dateFormat)}{isThisWeek ? ' · this week' : weekPassed ? ' · past' : ' · ahead'}</span>
          <button type="button" className="round-btn" onClick={() => moveWeek(1)} aria-label="Next week"><Icon name="chevron" size={15} /></button>
        </div>
        {!isThisWeek && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setWeekSt(thisWeek); setTaskDay(addDaysKey(thisWeek, 0)); }}>Back to this week</button>
        )}
      </div>

      <div className="v4-week-top">
        <section className="card v4-form-card glass">
          <header className="card-head compact">
            <div>
              <p className="eyebrow">Weekly plan</p>
              <h2 className="card-title small">Top three priorities for the week</h2>
              <p className="card-sub">Three is enough. They are your words, not tasks yet.</p>
            </div>
          </header>
          <div className="v4-priority-list">
            {Array.from({ length: 3 }, (_, i) => (
              <div key={i} className="v4-priority-row">
                <b>{i + 1}</b>
                <input className="input" value={plan.topThree?.[i] ?? ''} onChange={(e) => setTop(i, e.target.value)} placeholder={i === 0 ? 'Most important outcome this week' : 'Another priority'} maxLength={160} aria-label={`Week priority ${i + 1}`} />
              </div>
            ))}
          </div>
          <Field label="Notes for the week" value={plan.notes} onChange={(v) => patchPlan({ notes: v })} placeholder="What is happening? What will you protect?" multiline maxLength={2000} />

          <div className="v4-review-block">
            <p className="eyebrow">Previous week · {facts.prevStart} → {facts.prevEnd}</p>
            {facts.accomplishments.length === 0 ? (
              <p className="empty-note">No recorded activity in the previous week.</p>
            ) : (
              <ul className="v4-accomplish-list">
                {facts.accomplishments.map((a) => (
                  <li key={a}><Icon name="check" size={13} /> {a}</li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <section className="card v4-form-card glass">
          <header className="card-head compact">
            <div>
              <p className="eyebrow">Workload</p>
              <h2 className="card-title small">{LOAD_LABELS[workload.level]}</h2>
              <p className="card-sub">
                {fmtMinutes(workload.plannedTotal)} of open task work planned · {fmtMinutes(workload.availableTotal)} available ({state.profile.availableMinutes} min a day from your profile).
              </p>
            </div>
            <span className={`v4-load-pill ${workload.level}`}>{workload.loadPct}%</span>
          </header>
          <Bar3D value={Math.min(100, workload.loadPct)} color={workload.level === 'overloaded' ? 'var(--danger)' : workload.level === 'full' ? 'var(--v4-amber, #e0a84a)' : 'var(--accent)'} label="Weekly workload" />
          <div className="v4-load-grid">
            {workload.days.map((d) => (
              <div key={d.key} className={`v4-load-day ${d.level} ${d.key === todayK ? 'today' : ''}`} title={`${d.key}: ${d.planned} of ${d.available} min planned`}>
                <span className="v4-load-day-name">{d.label.split(' ')[0]}</span>
                <div className="v4-load-bar" aria-hidden="true"><i style={{ height: `${Math.min(100, d.loadPct)}%` }} /></div>
                <span className="v4-load-day-val">{d.planned > 0 ? `${Math.round(d.planned)}m` : '—'}</span>
                <span className="v4-load-day-num">{d.label.split(' ')[1]}</span>
              </div>
            ))}
          </div>
          {workload.overloadedDays.length > 0 && (
            <p className="inline-hint" role="status">
              Overloaded {workload.overloadedDays.length === 1 ? 'day' : 'days'}: {workload.overloadedDays.map((k) => formatDateKey(k)).join(', ')}. Move a task or lower a day's load. Nothing moves by itself.
            </p>
          )}
          {workload.plannedTotal === 0 && (
            <p className="field-hint">No open tasks have a due date this week. Add one below, or set due dates on tasks to plan the load.</p>
          )}

          <form className="v4-plan-task-form" onSubmit={addPlannedTask}>
            <input className="input" value={taskTitle} onChange={(e) => setTaskTitle(e.target.value)} placeholder="Add a task to a day this week…" aria-label="Task title for this week" maxLength={200} />
            <select className="select" value={taskDay} onChange={(e) => setTaskDay(e.target.value)} aria-label="Day for the task">
              {dayOptions.map((k) => (
                <option key={k} value={k}>{formatDateKey(k, state.settings.dateFormat).slice(0, 5)}</option>
              ))}
            </select>
            <select className="select" value={taskMinutes} onChange={(e) => setTaskMinutes(e.target.value)} aria-label="Estimated minutes">
              {['15', '30', '45', '60', '90', '120'].map((m) => (
                <option key={m} value={m}>{m} min</option>
              ))}
            </select>
            <select className="select" value={taskGoal} onChange={(e) => setTaskGoal(e.target.value)} aria-label="Linked goal (optional)">
              <option value="">No goal link</option>
              {state.goals.filter((g) => !g.archived).map((g) => (
                <option key={g.id} value={g.id}>{g.title}</option>
              ))}
            </select>
            <button type="submit" className="btn btn-primary btn-sm" disabled={!taskTitle.trim()}><Icon name="plus" size={13} /> Add task</button>
          </form>
        </section>
      </div>

      <div className="v4-plan-grid">
        <section className="card v4-form-card">
          <header className="card-head compact">
            <div>
              <p className="eyebrow">Unfinished tasks</p>
              <h2 className="card-title small">From earlier days and last week</h2>
              <p className="card-sub">Move a task into this week, or cancel it. Cancelled tasks are not counted as failures.</p>
            </div>
            <span className="soft-pill">{facts.unfinished.length}</span>
          </header>
          {facts.unfinished.length === 0 ? (
            <p className="empty-note">Nothing is unfinished from before this week. A clear start.</p>
          ) : (
            <ul className="v4-overdue-list">
              {facts.unfinished.map((t) => (
                <li key={t.id}>
                  <span>
                    <strong>{t.title}</strong>
                    <em>{t.dueDate} · {t.minutes} min{t.goalId ? ` · ${state.goals.find((g) => g.id === t.goalId)?.title ?? 'goal'}` : ''}</em>
                  </span>
                  <span className="v4-overdue-actions">
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => moveTask(t.id)}>Move into this week</button>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => cancelTask(t.id)}>Cancel</button>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <div className="v4-plan-side">
          <section className="card v4-form-card">
            <header className="card-head compact">
              <div>
                <p className="eyebrow">Goal progress</p>
                <h2 className="card-title small">Where each goal stands</h2>
              </div>
            </header>
            {facts.goals.length === 0 ? (
              <p className="empty-note">No active goals yet.</p>
            ) : (
              <ul className="v4-mini-goals">
                {facts.goals.slice(0, 8).map(({ goal, pct, health }) => (
                  <li key={goal.id}>
                    <div className="v4-mini-goal-row">
                      <Ring value={pct} size={40} stroke={6} color="var(--accent)"><span>{pct}%</span></Ring>
                      <div>
                        <strong>{goal.title}</strong>
                        <em>{health} · due {goalDeadlineKey(goal)}</em>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {onNavigate && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => onNavigate('goals')}>
                Open Goals <Icon name="arrow" size={12} />
              </button>
            )}
          </section>

          <section className="card v4-form-card">
            <header className="card-head compact">
              <div>
                <p className="eyebrow">Upcoming deadlines</p>
                <h2 className="card-title small">The next two weeks</h2>
              </div>
            </header>
            {facts.upcoming.length === 0 ? (
              <p className="empty-note">No goal deadlines or milestone dates in the next two weeks.</p>
            ) : (
              <ul className="v4-upcoming-list">
                {facts.upcoming.map((u, i) => (
                  <li key={`${u.kind}-${i}`}>
                    <span className={`v4-up-kind ${u.kind}`}>{u.kind === 'goal' ? 'Goal' : 'Milestone'}</span>
                    <strong>{u.title}</strong>
                    <em>{formatDateKey(u.date, state.settings.dateFormat)}</em>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
