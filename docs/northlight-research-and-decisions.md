# Northlight — research notes and build decisions

This note records the research and the product decisions behind the Habits module, the Year view
and the integration work. It is an internal document for the project.

## 1. What was already there

- Vite + React 19 + TypeScript, hand-written CSS, no UI libraries. Store in `src/store.tsx`, saved in
  `localStorage` under `northlight-2027-v1`.
- Today, Goals and Calendar pages. Calendar has month and week views, drag-to-reschedule and 2027
  entries (events, bills, birthdays).
- Shared design language: warm cream surfaces, pine accent, gold detail, Fraunces + Manrope, light
  and dark themes.

## 2. Competitor patterns that were worth taking

Sources: habit-tracker feature comparisons and product docs (Habitify, Streaks, Loop Habit
Tracker, HabitNow, Productive, TickTick, EasyHabits, ByDesign), reviewed in December 2026.

| Pattern | Seen in | Decision for Northlight |
| --- | --- | --- |
| One-tap check-in from the home screen and from the habit list | Almost every tracker | **Yes.** Today card ticks habits; each habit card has quick controls. |
| Multiple tracking types: yes/no, count, duration, rating | Habitify, Streaks, Loop | **Yes.** Binary, number, duration, rating 1–5. |
| Flexible schedules: chosen weekdays, intervals, rest days that are never "missed" | Streaks, Loop, Habitify | **Yes.** Every day, chosen days, every N days; scheduled-only counting. |
| Forgiving streaks: one missed day does not reset the chain | Loop ("score"), Habitify skips, HabitKit | **Partly.** One missed scheduled day in a row is a grace day; two missed in a row restart the streak. Planned rest days and paused periods never break it. |
| Streak vs consistency: long-term score separate from the chain | Loop, Habitify | **Yes.** Streak, longest streak, consistency %, full target days, missed days. |
| Heatmap / calendar history with intensity | GitHub-style heatmaps in EasyHabits, Habitify | **Yes.** 12-week strip on each habit, 16-week grid in details, full-year heatmap on Year. |
| Minimum version / "show up small" option | Habitify, Loop-style partial credit | **Yes.** Optional minimum target keeps a streak; only the full target counts as "complete". |
| Gentle recovery after missed days | Habitify "off mode", pause options | **Yes.** A recovery banner suggests lowering the target or pausing 7 days. It never changes anything without a click. |
| Templates and starter routines | EasyHabits, many trackers | **Yes.** 10 editable habit templates. |
| Habit stacking ("after X, I do Y") | Habitify reminders, behavioural literature | **Yes, lightly.** A habit can name the habit it follows; shown on cards and Today. No forced sequences. |
| Pause and vacation mode | Habitify, Productive, Do Habits | **Yes.** "Pause until" date; paused days are rest days. |
| Custom categories | TickTick, Habitify | **Yes.** Custom name + colour, stored with the planner. |
| Experiments, correlations, AI coaching | Various premium tiers | **No for now.** They need long, clean data and honest statistics. Adding them now would risk inventing insights. |

### Rejected or deferred

- **Browser push notifications / reminders.** A web page cannot promise reliable background
  delivery without a service worker and a server. The preferred time is shown as an in-app cue only,
  and the form says so. No notification permissions are requested.
- **Location reminders.** No reliable cross-browser support without native shells. Rejected.
- **Weekly-target (N times a week) schedules.** Adds ambiguous streak maths; chosen weekdays and
  fixed intervals cover the same need more clearly. Deferred.
- **XP, badges, loss mechanics.** The brief asks for consistency without punishment. Achievements
  were left out rather than adding pressure; streak milestones are acknowledged in the status line.
- **Routines, experiments, correlations, journaling, achievements, AI.** Out of scope for this
  pass. The data model (stable ids, dated log, focus log, reflections) is ready for them.
- **Third-party chart or state libraries.** Not needed; the existing store and hand-written SVG/CSS
  charts keep the bundle small.

## 3. Behavioural research used

- **Implementation intentions (if–then plans).** Gollwitzer; meta-analysis by Gollwitzer & Sheeran
  (2006). The habit form has a notes field with an if–then example.
- **Habit stacking.** Clear's "after [current habit], I will [new habit]"; Keller et al. trial
  comparing routine-based cues with time-based cues. Northlight supports both a cue time and an
  optional "stack after" habit, without claiming one is stronger.
- **Missing one day is not failure.** Lally et al. (2010): one missed opportunity had little effect
  on the habit-formation curve. Used for the grace-day rule and the recovery banner language:
  no shame, small targets, no "catch up" pressure.
- **Self-compassion after a lapse** (Neff): recovery copy offers a smaller version or a pause.
- The app does **not** claim a fixed number of days to form a habit.

## 4. Data architecture decisions

- `Habit` keeps its old fields (`week`, `streak`) and gains optional rich fields, so old data loads.
- New `habitLog`: `date key -> habit id -> { value, skipped? }` is the single source of truth. Today,
  Habits, Goals, and Year read and write the same log.
- Local date keys (`YYYY-MM-DD`) are used everywhere. Day arithmetic goes through UTC noon so DST
  does not shift a date.
- **Migration (v1 → v2).** If saved data has no `habitLog`, the old `week[]` ticks for the current
  week (up to today) become log entries and the habit starts on that Monday. No older history is
  invented. The migration runs once because the saved state now has a `habitLog`. An explicitly
  empty log is kept empty.
- Unreadable habits, log entries, focus entries, categories and reflections are dropped safely.
  Corrupt JSON falls back to the sample planner.
- `focusLog` records minutes and sessions per day. The focus timer now uses an end timestamp
  (`Date.now()`), so a throttled or sleeping tab cannot make it drift.
- `reflections` stores the Year page notes per year. `categories` stores custom habit categories.
- Streaks: scheduled days only; today open is neutral; rest/skip is neutral; one missed scheduled
  day in a row is forgiven; two in a row restart. Consistency = checked-in days ÷ due days.
- Year view is not tied to 2027. It opens on the current year when it holds data, otherwise on the
  2027 plan year, and can move across years. 2027 remains the goals year.

## 5. Information architecture

The sidebar keeps five working pages (Today, Goals, Calendar, Habits, Year). No empty placeholder
pages were added. Reminders, preferences, journal and backup screens were not built, so they are
not advertised. Privacy: data stays in this browser; the Year report says so.

## 6. V3 decisions (advanced features pass)

State version is 3. Storage key is unchanged (`northlight-2027-v1`). `normaliseState()` in
`src/stateSchema.ts` upgrades v1 and v2 data and cleans broken values, and the same function
validates imported backups.

- **Focus timer** — four modes (25 focus, 50 deep, 5 break, 15 break). Time is stored as
  timestamp segments. A session that crosses local midnight is split across both days. Breaks
  never count. Today's focus total is always derived from `focusLog[today]`. Old `focusHistory`
  values are converted into `focusLog` dates without inventing history.
- **Goals** — one progress mode per goal so nothing is counted twice: `milestones` (default),
  `manual`, `numeric` (current value against a target with a unit) or `habits` (average
  consistency of linked habits). Goals can be archived and restored; archived goals are left
  out of averages. Each goal can have a kind, deadline, notes and a progress update log.
- **Habits** — grace days are configurable per habit (0–3, default 1). A streak resets after
  more missed days than the grace allows; a rest or skip resets the miss count.
- **Routines** — ordered steps with an optional linked habit, duration, start time and days.
  A routine never ticks a habit by itself; it only shows whether the linked habit is done.
  There is one completion timestamp per routine per day, so duplicates are impossible.
- **Journal** — daily, gratitude, weekly review and free templates, mood/energy/stress ratings
  (1–5), tags, prompts, search and filters. It saves automatically to this device after a short
  pause. The weekly review is filled with real numbers (habit consistency, focus, tasks).
  Today's mood and the journal mood for today stay in sync. Entries never leave the browser.
- **Insights** — periods 7/30/90 days, 6/12 months or a custom range, compared with the
  previous period of equal length. Every insight names its period, sample size and confidence.
  Small samples say so; a pattern is not a cause. Data comes only from the user's records.
- **Experiments** — a habit experiment has a name, hypothesis, linked habits, a date range and
  notes. It shows the facts of baseline (the 14 days before) against the days during the
  experiment, with a warning when the sample is too small.
- **Achievements** — 15 local milestones computed from real records. They cannot be edited.
- **Reminders** — browser notifications only while Northlight is open in a tab. Once per day
  per reminder, per-type switches, quiet hours, 12h/24h format. No background service exists.
- **Settings** — theme (light, dark, system), week start, time and date formats, calendar
  layers, reminders, JSON backup export, import with preview and Merge/Replace, CSV exports for
  habits, focus, journal and goals, reset settings, reset sample data.
- **Data transfer** — backup includes app name, backup version and state version. Import
  rejects files that are not Northlight data. Merge keeps both sides and prefers the newer
  record. Replace asks for confirmation. CSV text starting with `= + - @` is escaped.
- **Navigation** — eight tabs: Today, Goals, Calendar, Habits, Routines, Journal, Insights,
  Year. Settings opens from the gear in the sidebar and the mobile header.

### Tests and checks

- `npm test` runs 67 unit tests in 4 files: dates and habits, focus and goals, state schema and
  transfer, routines/journal/insights/reminders.
- `npm run build` runs the TypeScript check and the Vite build.
- Browser checks covered every page at desktop and 390/360 px widths (no page overflow, no
  console errors), routine running and completion without ticking habits, journal autosave
  across reload, weekly review facts, numeric and manual goals, archive, calendar layers and
  month navigation, insights, achievements, experiments, settings, backup downloads, import
  preview/merge/validation, and the focus timer run to completion.

### Limits kept honest

- No account, no cloud sync, no AI, no social features, no payments, no push notifications.
- Journal and all other data stay in `localStorage`. Clearing browser data removes them; use
  Export first.
- Reminders need the tab open and browser permission.
- Experiments compare baseline and during periods as facts; they do not prove cause.
- A service worker is not used, so the app needs a network connection the first time it loads.
