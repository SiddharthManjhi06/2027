import type { JournalEntry, PlannerState } from './types';
import { addDaysKey, rangeSummary } from './habitLogic';
import { focusRangeTotals } from './focusLogic';
import { averageGoalPercent, closingGoals } from './goalLogic';
import { fmtMinutes } from './utils';

/* ------------------------------------------------------------------ */
/* Journal (pure logic)                                                */
/* ------------------------------------------------------------------ */

export interface JournalTemplate {
  id: string;
  name: string;
  blurb: string;
  icon: string;
  titleHint: string;
  bodyHint: string;
  show: { gratitude?: boolean; wins?: boolean; challenges?: boolean; lessons?: boolean; tomorrow?: boolean };
}

export const JOURNAL_TEMPLATES: JournalTemplate[] = [
  {
    id: 'daily',
    name: 'Daily reflection',
    blurb: 'A few honest lines about today.',
    icon: 'pen',
    titleHint: 'Today in one line',
    bodyHint: 'What happened? What did you notice? What do you want to remember?',
    show: { wins: true, challenges: true, tomorrow: true },
  },
  {
    id: 'gratitude',
    name: 'Gratitude',
    blurb: 'Three small things that were good.',
    icon: 'sun',
    titleHint: 'Three good things',
    bodyHint: 'Why did these three things matter today?',
    show: { gratitude: true },
  },
  {
    id: 'weekly',
    name: 'Weekly review',
    blurb: 'Look back at the week with kindness.',
    icon: 'calendar',
    titleHint: 'This week in a sentence',
    bodyHint: 'What worked? What felt heavy? What will you change next week?',
    show: { wins: true, challenges: true, lessons: true, tomorrow: true },
  },
  {
    id: 'monthly',
    name: 'Monthly review',
    blurb: 'Zoom out and see the pattern.',
    icon: 'year',
    titleHint: 'The month in one line',
    bodyHint: 'What changed this month? What are you proud of? What needs less of your energy?',
    show: { wins: true, challenges: true, lessons: true, tomorrow: true },
  },
  {
    id: 'goal',
    name: 'Goal reflection',
    blurb: 'Check in with one goal.',
    icon: 'goals',
    titleHint: 'Which goal is this about?',
    bodyHint: 'Where is this goal now? What is the next small step? What is in the way?',
    show: { wins: true, challenges: true, tomorrow: true },
  },
  {
    id: 'learning',
    name: 'Personal learning',
    blurb: 'One idea worth keeping.',
    icon: 'book',
    titleHint: 'What did I learn?',
    bodyHint: 'Write the idea in your own words. Where can you use it?',
    show: { lessons: true },
  },
  {
    id: 'clarity',
    name: 'Mental clarity',
    blurb: 'Empty the head onto the page.',
    icon: 'leaf',
    titleHint: 'What is on my mind?',
    bodyHint: 'Write without editing. What is really going on? What is the next calm step?',
    show: { challenges: true, tomorrow: true },
  },
];

export function journalTemplate(id: string): JournalTemplate {
  return JOURNAL_TEMPLATES.find((t) => t.id === id) ?? JOURNAL_TEMPLATES[0];
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function rating(v: unknown): number | undefined {
  return typeof v === 'number' && Number.isFinite(v) && v >= 1 && v <= 5 ? Math.round(v) : undefined;
}

export function sanitiseJournalEntry(raw: unknown): JournalEntry | null {
  if (!isRecord(raw)) return null;
  if (typeof raw.id !== 'string' || !raw.id.trim()) return null;
  const date = typeof raw.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.date) ? raw.date : null;
  if (!date) return null;
  const str = (v: unknown) => (typeof v === 'string' ? v : '');
  const now = new Date().toISOString();
  const tags = Array.isArray(raw.tags)
    ? [...new Set(raw.tags.filter((t): t is string => typeof t === 'string').map((t) => t.trim().toLowerCase()).filter(Boolean))].slice(0, 8)
    : [];
  const templateId = typeof raw.template === 'string' && JOURNAL_TEMPLATES.some((t) => t.id === raw.template) ? raw.template : 'daily';
  const entry: JournalEntry = {
    id: raw.id,
    date,
    template: templateId,
    title: str(raw.title).slice(0, 140),
    body: str(raw.body).slice(0, 20000),
    gratitude: str(raw.gratitude).slice(0, 4000) || undefined,
    wins: str(raw.wins).slice(0, 4000) || undefined,
    challenges: str(raw.challenges).slice(0, 4000) || undefined,
    lessons: str(raw.lessons).slice(0, 4000) || undefined,
    tomorrow: str(raw.tomorrow).slice(0, 2000) || undefined,
    tags,
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : now,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : now,
  };
  const mood = rating(raw.mood);
  const energy = rating(raw.energy);
  const stress = rating(raw.stress);
  if (mood) entry.mood = mood;
  if (energy) entry.energy = energy;
  if (stress) entry.stress = stress;
  if (tags.length === 0) delete entry.tags;
  return entry;
}

export function sanitiseJournal(raw: unknown): JournalEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: JournalEntry[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    const e = sanitiseJournalEntry(item);
    if (e && !seen.has(e.id)) {
      seen.add(e.id);
      out.push(e);
    }
  }
  return out;
}

export function entryHasContent(e: JournalEntry): boolean {
  return Boolean(e.title.trim() || e.body.trim() || e.gratitude?.trim() || e.wins?.trim() || e.challenges?.trim() || e.lessons?.trim() || e.tomorrow?.trim() || e.mood || e.energy || e.stress);
}

export function newJournalEntry(date: string, templateId = 'daily'): JournalEntry {
  const now = new Date().toISOString();
  return {
    id: `j-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    date,
    template: templateId,
    title: '',
    body: '',
    tags: [],
    createdAt: now,
    updatedAt: now,
  };
}

export interface JournalFilter {
  query?: string;
  mood?: number; // 0 = all
  from?: string;
  to?: string;
  tag?: string;
}

export function filterJournal(entries: JournalEntry[], filter: JournalFilter): JournalEntry[] {
  const q = (filter.query ?? '').trim().toLowerCase();
  return entries
    .filter((e) => {
      if (filter.mood && e.mood !== filter.mood) return false;
      if (filter.from && e.date < filter.from) return false;
      if (filter.to && e.date > filter.to) return false;
      if (filter.tag && !(e.tags ?? []).includes(filter.tag.toLowerCase())) return false;
      if (!q) return true;
      const hay = [e.title, e.body, e.gratitude, e.wins, e.challenges, e.lessons, e.tomorrow, (e.tags ?? []).join(' ')].filter(Boolean).join(' ').toLowerCase();
      return hay.includes(q);
    })
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
}

export function allTags(entries: JournalEntry[]): string[] {
  const set = new Set<string>();
  for (const e of entries) for (const t of e.tags ?? []) set.add(t);
  return [...set].sort();
}

export interface JournalDaySummary {
  key: string;
  mood?: number;
  energy?: number;
  stress?: number;
}

/** Picks one mood/energy/stress value per day (the latest updated entry with that value). */
export function journalDaySummaries(entries: JournalEntry[]): Record<string, JournalDaySummary> {
  const out: Record<string, JournalDaySummary> = {};
  const sorted = [...entries].sort((a, b) => a.updatedAt.localeCompare(b.updatedAt));
  for (const e of sorted) {
    const cur = out[e.date] ?? { key: e.date };
    if (e.mood) cur.mood = e.mood;
    if (e.energy) cur.energy = e.energy;
    if (e.stress) cur.stress = e.stress;
    out[e.date] = cur;
  }
  return out;
}

export function journalDaysInRange(entries: JournalEntry[], startKey: string, endKey: string): number {
  const set = new Set<string>();
  for (const e of entries) if (e.date >= startKey && e.date <= endKey) set.add(e.date);
  return set.size;
}

/** Text for a weekly review draft. Uses real data only; empty categories are left out. */
export function weeklyReviewDraft(state: PlannerState, today: string): { title: string; body: string } {
  const start = addDaysKey(today, -6);
  const active = state.habits.filter((h) => !h.archived);
  const s = rangeSummary(active, state.habitLog, start, today, today);
  const focus = focusRangeTotals(state.focusLog, start, today);
  const completedTasks = state.tasks.filter((t) => t.done).length;
  const avg = averageGoalPercent(state.goals, state.habits, state.habitLog, today);
  const closing = closingGoals(state.goals, state.habits, state.habitLog, today, 14);
  const lines: string[] = [];
  lines.push('What went well this week:');
  if (s.scheduled > 0) lines.push(`- Habits: ${s.done} of ${s.scheduled} check-ins (${s.consistency}%). ${s.perfectDays} perfect ${s.perfectDays === 1 ? 'day' : 'days'}.`);
  if (focus.sessions > 0) lines.push(`- Focus: ${fmtMinutes(focus.minutes)} in ${focus.sessions} ${focus.sessions === 1 ? 'session' : 'sessions'}.`);
  if (completedTasks > 0) lines.push(`- Tasks done: ${completedTasks}.`);
  lines.push('');
  lines.push('What was hard:');
  lines.push('- ');
  lines.push('');
  lines.push('What I learned:');
  lines.push('- ');
  lines.push('');
  lines.push('Next week, one change:');
  if (closing.length > 0) lines.push(`- Goal deadline soon: “${closing[0].goal.title}” (${closing[0].pct}%, ${closing[0].daysLeft} ${closing[0].daysLeft === 1 ? 'day' : 'days'} left).`);
  else lines.push('- ');
  if (avg > 0) lines.push(`- Goals average progress: ${avg}%.`);
  return { title: `Week of ${start} to ${today}`, body: lines.join('\n') };
}
