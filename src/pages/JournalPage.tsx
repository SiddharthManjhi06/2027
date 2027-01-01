import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon, type IconName } from '../icons';
import { usePlanner } from '../store';
import { useTodayKey } from '../hooks';
import type { JournalEntry } from '../types';
import {
  JOURNAL_TEMPLATES,
  allTags,
  entryHasContent,
  filterJournal,
  journalTemplate,
  newJournalEntry,
  weeklyReviewDraft,
} from '../journalLogic';
import { formatDateKey } from '../utils';

const MOOD_LABELS: Record<number, string> = { 1: 'Heavy', 2: 'Tender', 3: 'Steady', 4: 'Bright', 5: 'Radiant' };
const MOOD_COLORS: Record<number, string> = { 1: '#5f7a94', 2: '#927fa8', 3: '#7fa08c', 4: '#d2a24a', 5: '#d9795d' };

function excerpt(e: JournalEntry): string {
  const text = e.body || e.gratitude || e.wins || e.challenges || e.lessons || e.tomorrow || '';
  return text.replace(/\s+/g, ' ').trim().slice(0, 110);
}

export function JournalPage() {
  const { state, update } = usePlanner();
  const todayK = useTodayKey();

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<JournalEntry | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [savedAt, setSavedAt] = useState('');
  const [query, setQuery] = useState('');
  const [moodFilter, setMoodFilter] = useState(0);
  const [tagFilter, setTagFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [tagInput, setTagInput] = useState('');
  const [listOpen, setListOpen] = useState(true);
  const existedRef = useRef<Set<string>>(new Set(state.journal.map((e) => e.id)));

  const entries = state.journal;
  const filtered = useMemo(
    () => filterJournal(entries, { query, mood: moodFilter, tag: tagFilter, from: fromDate, to: toDate }),
    [entries, query, moodFilter, tagFilter, fromDate, toDate],
  );
  const tags = useMemo(() => allTags(entries), [entries]);
  const todayEntry = entries.find((e) => e.date === todayK);

  // Keep the "already saved" set current when entries are added or deleted elsewhere.
  useEffect(() => {
    existedRef.current = new Set(state.journal.map((e) => e.id));
  }, [state.journal]);

  const selectEntry = (entry: JournalEntry) => {
    setSelectedId(entry.id);
    setDraft({ ...entry });
    setDirty(false);
    setSaveState('saved');
    setSavedAt('');
    setTagInput((entry.tags ?? []).join(', '));
    setListOpen(false);
  };

  const startNew = (templateId = 'daily', prefill?: { title: string; body: string; date?: string }) => {
    const entry = newJournalEntry(prefill?.date ?? todayK, templateId);
    if (prefill) {
      entry.title = prefill.title;
      entry.body = prefill.body;
    }
    setSelectedId(entry.id);
    setDraft(entry);
    setDirty(Boolean(prefill));
    setSaveState('idle');
    setSavedAt('');
    setTagInput('');
    setListOpen(false);
  };

  const edit = (patch: Partial<JournalEntry>) => {
    setDraft((d) => (d ? { ...d, ...patch } : d));
    setDirty(true);
    setSaveState('saving');
  };

  // Debounced autosave. New entries are only written once they have some content, so an
  // accidental "New entry" click never leaves an empty record behind.
  useEffect(() => {
    if (!draft || !dirty) return;
    const exists = existedRef.current.has(draft.id);
    if (!exists && !entryHasContent(draft)) {
      setSaveState('idle');
      return;
    }
    const timer = window.setTimeout(() => {
      const now = new Date();
      const next: JournalEntry = { ...draft, updatedAt: now.toISOString() };
      update((s) => {
        const has = s.journal.some((e) => e.id === next.id);
        const journal = has ? s.journal.map((e) => (e.id === next.id ? next : e)) : [...s.journal, next];
        const syncMood = next.date === todayK && typeof next.mood === 'number' && next.mood >= 1 && s.mood !== next.mood;
        return { ...s, journal, mood: syncMood ? (next.mood as number) : s.mood };
      });
      existedRef.current.add(next.id);
      setDirty(false);
      setSaveState('saved');
      setSavedAt(now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }));
    }, 550);
    return () => window.clearTimeout(timer);
  }, [draft, dirty, todayK, update]);

  const deleteEntry = (entry: JournalEntry) => {
    if (!window.confirm(`Delete the journal entry from ${formatDateKey(entry.date, state.settings.dateFormat)}? This cannot be undone.`)) return;
    update((s) => ({ ...s, journal: s.journal.filter((e) => e.id !== entry.id) }));
    existedRef.current.delete(entry.id);
    if (selectedId === entry.id) {
      setSelectedId(null);
      setDraft(null);
      setDirty(false);
      setSaveState('idle');
    }
  };

  const applyTagInput = (value: string) => {
    setTagInput(value);
    const list = value
      .split(',')
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean)
      .slice(0, 8);
    edit({ tags: [...new Set(list)] });
  };

  const template = draft ? journalTemplate(draft.template) : JOURNAL_TEMPLATES[0];
  const dateFmt = state.settings.dateFormat;
  const isNew = draft ? !existedRef.current.has(draft.id) : false;

  const startWeeklyReview = () => {
    const review = weeklyReviewDraft(state, todayK);
    startNew('weekly', { title: review.title, body: review.body });
  };

  const clearFilters = () => {
    setQuery('');
    setMoodFilter(0);
    setTagFilter('');
    setFromDate('');
    setToDate('');
  };
  const hasFilter = Boolean(query || moodFilter || tagFilter || fromDate || toDate);

  return (
    <div className="page journal-page">
      <header className="page-head">
        <div>
          <p className="page-eyebrow">
            <span className="eyebrow-rule" aria-hidden="true" /> Journal
          </p>
          <h1>
            A quiet place to <em>think.</em>
          </h1>
          <p className="page-sub">
            Write freely, or start from a template. Entries stay in this browser only. They are never sent
            anywhere. Export or delete them any time from Settings.
          </p>
        </div>
        <div className="page-head-actions">
          <button type="button" className="btn btn-ghost" onClick={startWeeklyReview}>
            <Icon name="calendar" size={15} /> Weekly review
          </button>
          <button type="button" className="btn btn-primary" onClick={() => startNew('daily')}>
            <Icon name="plus" size={16} /> New entry
          </button>
        </div>
      </header>

      <div className="jr-today-strip card">
        <div>
          <p className="eyebrow">Today</p>
          <p className="jr-today-line">
            {todayEntry ? (
              <>
                <Icon name="check" size={14} /> You wrote today{todayEntry.mood ? ` · mood ${MOOD_LABELS[todayEntry.mood].toLowerCase()}` : ''}.
              </>
            ) : (
              <>Nothing written for today yet. A few lines are enough.</>
            )}
          </p>
        </div>
        {todayEntry ? (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => selectEntry(todayEntry)}>
            Open today’s entry
          </button>
        ) : (
          <button type="button" className="btn btn-primary btn-sm" onClick={() => startNew('daily')}>
            <Icon name="pen" size={14} /> Write a few lines
          </button>
        )}
      </div>

      <div className={`jr-layout ${listOpen ? 'show-list' : 'show-editor'}`}>
        <aside className="card jr-list-card" aria-label="Journal entries">
          <div className="jr-filters">
            <div className="jr-search">
              <Icon name="search" size={15} />
              <input
                className="input"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search entries…"
                aria-label="Search journal entries"
              />
            </div>
            <div className="jr-filter-row">
              <select className="select" value={moodFilter} onChange={(e) => setMoodFilter(Number(e.target.value))} aria-label="Filter by mood">
                <option value={0}>All moods</option>
                {[5, 4, 3, 2, 1].map((m) => (
                  <option key={m} value={m}>
                    {MOOD_LABELS[m]}
                  </option>
                ))}
              </select>
              <select className="select" value={tagFilter} onChange={(e) => setTagFilter(e.target.value)} aria-label="Filter by tag">
                <option value="">All tags</option>
                {tags.map((t) => (
                  <option key={t} value={t}>
                    #{t}
                  </option>
                ))}
              </select>
            </div>
            <div className="jr-filter-row">
              <label className="jr-date">
                <span>From</span>
                <input className="input" type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
              </label>
              <label className="jr-date">
                <span>To</span>
                <input className="input" type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} />
              </label>
            </div>
            {hasFilter && (
              <button type="button" className="link-btn" onClick={clearFilters}>
                Clear filters
              </button>
            )}
          </div>

          <div className="jr-list">
            {filtered.length === 0 ? (
              <p className="empty-note">
                {entries.length === 0 ? 'No entries yet. Start with today.' : 'No entries match these filters.'}
              </p>
            ) : (
              filtered.map((e) => {
                const tpl = journalTemplate(e.template);
                const active = selectedId === e.id;
                return (
                  <button
                    key={e.id}
                    type="button"
                    className={`jr-item ${active ? 'active' : ''}`}
                    onClick={() => selectEntry(e)}
                    aria-current={active ? 'true' : undefined}
                  >
                    <span className="jr-item-top">
                      <b>{formatDateKey(e.date, dateFmt)}</b>
                      {e.mood ? (
                        <span className="jr-mood-dot" style={{ background: MOOD_COLORS[e.mood] }} title={`Mood: ${MOOD_LABELS[e.mood]}`}>
                          {e.mood}
                        </span>
                      ) : null}
                    </span>
                    <span className="jr-item-title">{e.title.trim() || tpl.name}</span>
                    {excerpt(e) && <span className="jr-item-excerpt">{excerpt(e)}</span>}
                    <span className="jr-item-meta">
                      <Icon name={tpl.icon as IconName} size={11} /> {tpl.name}
                      {(e.tags ?? []).length > 0 && <> · {(e.tags ?? []).map((t) => `#${t}`).join(' ')}</>}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        <section className="card jr-editor-card" aria-label="Journal editor">
          {!draft ? (
            <div className="jr-empty">
              <span className="icon-badge violet">
                <Icon name="pen" size={18} />
              </span>
              <h2>Pick an entry, or start a new one</h2>
              <p>Choose a template below. You can change any part of it as you write.</p>
              <div className="jr-tpl-grid">
                {JOURNAL_TEMPLATES.map((t) => (
                  <button key={t.id} type="button" className="jr-tpl" onClick={() => startNew(t.id)}>
                    <Icon name={t.icon as IconName} size={16} />
                    <b>{t.name}</b>
                    <em>{t.blurb}</em>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
              <header className="jr-editor-head">
                <button type="button" className="btn btn-ghost btn-sm jr-back" onClick={() => setListOpen(true)}>
                  <Icon name="chevron" size={13} className="flip" /> Entries
                </button>
                <div className="jr-editor-status" role="status" aria-live="polite">
                  {dirty && !(isNew && !entryHasContent(draft)) ? (
                    <>Saving…</>
                  ) : saveState === 'saved' && !isNew ? (
                    <>
                      <Icon name="check" size={12} /> Saved on this device{savedAt ? ` at ${savedAt}` : ''}
                    </>
                  ) : (
                    <>Draft · not saved yet</>
                  )}
                </div>
                <div className="jr-editor-actions">
                  <button type="button" className="ghost-btn" onClick={() => deleteEntry(draft)} aria-label="Delete this entry" title="Delete entry">
                    <Icon name="trash" size={15} />
                  </button>
                </div>
              </header>

              <div className="jr-editor-top">
                <label className="field jr-date-field">
                  <span>Date</span>
                  <input className="input" type="date" value={draft.date} onChange={(e) => edit({ date: e.target.value || todayK })} />
                </label>
                <label className="field jr-tpl-field">
                  <span>Template</span>
                  <select className="select" value={draft.template} onChange={(e) => edit({ template: e.target.value })}>
                    {JOURNAL_TEMPLATES.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <input
                className="jr-title-input"
                value={draft.title}
                onChange={(e) => edit({ title: e.target.value })}
                placeholder={template.titleHint}
                aria-label="Entry title"
                maxLength={140}
              />

              <div className="jr-ratings">
                <RatingRow label="Mood" value={draft.mood} onChange={(v) => edit({ mood: v })} labels={MOOD_LABELS} colors={MOOD_COLORS} />
                <RatingRow label="Energy" value={draft.energy} onChange={(v) => edit({ energy: v })} labels={{ 1: 'Empty', 2: 'Low', 3: 'Okay', 4: 'Good', 5: 'Full' }} colors={MOOD_COLORS} />
                <RatingRow label="Stress" value={draft.stress} onChange={(v) => edit({ stress: v })} labels={{ 1: 'Calm', 2: 'Mild', 3: 'Some', 4: 'High', 5: 'Heavy' }} colors={{ 1: '#7fa08c', 2: '#8fa88a', 3: '#d2a24a', 4: '#d08a58', 5: '#c96b52' }} />
              </div>

              <label className="field">
                <span>Free writing</span>
                <textarea
                  className="input jr-body"
                  rows={7}
                  value={draft.body}
                  onChange={(e) => edit({ body: e.target.value })}
                  placeholder={template.bodyHint}
                />
              </label>

              <div className="jr-extra-grid">
                {template.show.gratitude && (
                  <label className="field">
                    <span>Gratitude</span>
                    <textarea className="input" rows={2} value={draft.gratitude ?? ''} onChange={(e) => edit({ gratitude: e.target.value })} placeholder="Three small things…" />
                  </label>
                )}
                {template.show.wins && (
                  <label className="field">
                    <span>Daily wins</span>
                    <textarea className="input" rows={2} value={draft.wins ?? ''} onChange={(e) => edit({ wins: e.target.value })} placeholder="What went well?" />
                  </label>
                )}
                {template.show.challenges && (
                  <label className="field">
                    <span>Challenges</span>
                    <textarea className="input" rows={2} value={draft.challenges ?? ''} onChange={(e) => edit({ challenges: e.target.value })} placeholder="What felt hard?" />
                  </label>
                )}
                {template.show.lessons && (
                  <label className="field">
                    <span>Lessons learned</span>
                    <textarea className="input" rows={2} value={draft.lessons ?? ''} onChange={(e) => edit({ lessons: e.target.value })} placeholder="What will you keep?" />
                  </label>
                )}
                {template.show.tomorrow && (
                  <label className="field jr-wide">
                    <span>Tomorrow’s intention</span>
                    <input className="input" value={draft.tomorrow ?? ''} onChange={(e) => edit({ tomorrow: e.target.value })} placeholder="One gentle intention…" maxLength={200} />
                  </label>
                )}
              </div>

              <label className="field">
                <span>Tags (optional, comma separated)</span>
                <input className="input" value={tagInput} onChange={(e) => applyTagInput(e.target.value)} placeholder="e.g. calm, work, family" maxLength={120} />
              </label>

              <p className="jr-privacy">
                <Icon name="leaf" size={12} /> Private to this browser. Journal text is not sent to any service, and it is not used by any AI feature.
              </p>
            </>
          )}
        </section>
      </div>
    </div>
  );
}

interface RatingRowProps {
  label: string;
  value?: number;
  onChange: (value: number | undefined) => void;
  labels: Record<number, string>;
  colors: Record<number, string>;
}

function RatingRow({ label, value, onChange, labels, colors }: RatingRowProps) {
  return (
    <div className="jr-rating-row">
      <span className="mini-label">{label}</span>
      <div className="jr-rating-btns" role="radiogroup" aria-label={label}>
        {[1, 2, 3, 4, 5].map((n) => {
          const on = value === n;
          return (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={on}
              className={`jr-rating ${on ? 'on' : ''}`}
              style={on ? { background: colors[n], borderColor: colors[n] } : undefined}
              onClick={() => onChange(on ? undefined : n)}
              title={labels[n]}
            >
              {n}
            </button>
          );
        })}
        <span className="jr-rating-label">{value ? labels[value] : 'Not set'}</span>
      </div>
    </div>
  );
}
