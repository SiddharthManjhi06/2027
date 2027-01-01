# Northlight V4 — Audit, Behavioral Research, Plan and Handover

Date: 28 December 2026. Scope: transform the V3 planner into a full-year consistency and execution system. No backend, no accounts, no cloud. All data stays in the browser.

---

## 1. Product audit (before any V4 change)

The V3 code was inspected directly (types, store, schema, logic modules, pages, CSS, tests). Findings:

### 1.1 Genuinely implemented in V3

- Nine pages: Today, Goals, Calendar, Habits, Routines, Journal, Insights, Year, Settings. Hash routing in `src/App.tsx`, sidebar navigation in `src/components/Sidebar.tsx`.
- State v3 in `localStorage` under `northlight-2027-v1`; `normaliseState` in `src/stateSchema.ts` migrates old data and cleans bad values.
- Habits: schedules (daily, weekdays, interval), four types (binary, number, duration, rating), minimum versions (`minTarget`), grace days, pause/end dates, stacking (`afterId`), heatmaps, statistics, recovery candidates, templates.
- Goals: milestones, manual, numeric and habit-consistency measures; deadlines; archive; focus (max 3); progress updates.
- Focus timer with midnight split (`src/focusLogic.ts`), routines with ordered steps and runs, journal with templates and autosave, insights with periods and evidence labels, experiments, 15 achievement definitions, in-tab browser reminders with quiet hours, JSON backup/import with merge/replace, CSV exports, settings (theme, formats, week start, calendar layers, reminders).
- 67 unit tests in 4 files; `tsc --noEmit` clean; production build with vendor split.

### 1.2 Partially implemented or missing

| Area | Gap found |
| --- | --- |
| Annual execution | No year vision, life areas, quarterly, monthly or weekly planning. Goals were single flat cards. |
| Goal health | No on-track / at-risk / overdue / paused state, no pace calculation, no recovery workflow. |
| Goal hierarchy | `parentId`-style links, goal types (numeric, milestone, habit, project, manual, maintenance), priority, difficulty and expected effort were absent. |
| Milestones | No target dates, no dependencies, no completion dates. |
| Tasks | No due date, goal link, energy, cancelled state or completion date. This blocked workload, execution consistency and goal traceability. |
| Consistency | One habit rate only. No separate habit, goal, execution and focus dimensions; no recovery summary; no cross-range dashboard. |
| Habit consistency | Minimum-only days were counted inside "done" everywhere; the dashboard did not separate full target, minimum, partial, missed, excused and recovery days. |
| Reflection | No daily shutdown, no future-self letters, no life timeline. |
| Personal profile | No working hours, available time, energy pattern, focus target. |
| Visual system | Warm green theme only; no accent choice, no reduced-motion control, flat CSS bar charts, no glass/depth layer. |

### 1.3 Incorrect or unsafe details found

- `goalYear()` and the fallback in `goalDeadlineKey()` were hardcoded to 2027. A goal without a deadline always landed in 2027.
- `focusRangeTotals()` always returned `longestSession: 0` (unused, but a false value in a shared helper).
- Tasks were copied through `normaliseState` without validation (`as PlannerState['tasks']`), unlike every other record type. Malformed imported tasks survived.
- `minimumLabel` style text produced "1 glasses" for a minimum of one.
- Achievements in the life timeline would have shown raw ids instead of titles.
- No favicon, so the browser logged one 404 per first visit.

### 1.4 Duplicated or blocking decisions

- Task completion was toggled inline in several pages without a date stamp; V4 added `doneDate` at every toggle and shared helpers.
- `stateSchema` is the single cleaning layer; all new V4 records are validated there and in `planLogic.ts`. No new source of truth was added.
- Page modules remain plain React with pure logic modules; this stays buildable and fast without new dependencies.

---

## 2. Behavioral research → product mapping

| Principle (source) | What it means | Feature built in Northlight V4 |
| --- | --- | --- |
| BJ Fogg, Fogg Behavior Model: Behavior = Motivation × Ability × Prompt | Make the action tiny and the prompt obvious. | Minimum versions per habit (`minTarget`), one-tap minimum chips in the recovery banner, Today load card, habit time cues, routine "Tick next". |
| James Clear, Atomic Habits: cues, implementation intentions, identity, environment | Plan the when and where; keep identity small and repeatable. | Preferred habit time, habit stacking (`afterId`), daily intention, daily shutdown "tomorrow's first priority", year theme/identity statement. |
| Gollwitzer, implementation intentions ("when X, then Y") | Concrete plans raise follow-through. | Routine steps with times, day-level task planning in the week view, weekly top three, goal-linked tasks. |
| Oettingen, WOOP / mental contrasting | Contrast the wished outcome with real obstacles. | Year vision fields (success definition, stop doing), month constraints, weekly notes, "why it matters" per goal. |
| Deci & Ryan, Self-Determination Theory (autonomy, competence, relatedness) | Lasting motivation needs autonomy, visible competence and connection. | The user owns ratings, targets and recovery choices; nothing moves without a button press; progress shown as facts; values/people priorities in the vision. |
| Locke & Latham, goal-setting theory | Specific, challenging goals with feedback work best. | Numeric targets, monthly targets vs actuals, milestone dates, required pace per week. |
| Carver & Scheier, feedback loops | Compare current state with a reference and adjust. | Transparent goal health rules (expected vs actual progress), recovery plan with projected finish, weekly planned-vs-actual facts. |
| Lally et al., habit automaticity (median ~66 days, wide range) | Habits need repetition over months, not magic 21 days. | 84-day sample history, 90-day and quarter ranges, consistency over streaks, heatmaps. |
| Marlatt, relapse prevention / harm reduction | A lapse is data, not failure. | Recovery workflow after 3+ days of inactivity, minimum versions, rest/excused days never counted as misses, neutral wording, cancelled tasks not counted as failures. |
| Sweller, cognitive load; decision fatigue | Fewer open loops and decisions. | Top three limits, one-tap habit ticks, max three focus goals, recovery banner sorted to a few minimum chips, daily shutdown in one minute. |
| Kahneman & Tversky, planning fallacy | People underestimate time. | Task duration estimates, weekly workload vs available minutes, overloaded-day warning, daily shutdown "what remains?". |
| Attention management | Protect deep work. | Focus timer, focus consistency, planned session target, focus trend chart. |

Product references and what was taken (and not taken):

- **Todoist / TickTick**: natural-language quick add (`parseTaskInput` already existed) and due dates. Not copied: nested projects, karma points.
- **Things 3**: calm typography and few controls. Not copied: paywall-style rigid lists.
- **Structured**: vertical day timeline — already present as Today's Timeline; V4 adds a week load strip.
- **Streaks / Habitify / Loop Habit Tracker**: flexible schedules, minimum versions, heatmaps. Not copied: all-or-nothing streak pressure; Northlight keeps grace days and explicitly counts recovery days.
- **Notion**: templates and reflection prompts. Not copied: manual database building.
- **Apple Calendar**: layered calendars; already in Calendar. **Apple Health / Fitness**: rings and trend emphasis — V4 uses a dimensional progress bar and layered area charts.
- **Day One**: private reflection, tags, future letters — V4 adds sealed future-self letters stored only locally.

---

## 3. Implementation plan and what was delivered

| Priority | Item | Status |
| --- | --- | --- |
| P0 | Task validation, multi-year goals, favicon, honest helpers | Done |
| P1 | Year vision page (theme, statement, 5 priorities, milestones, stop/learn/experience/success, reflection) | Done — `Plan → Year vision` |
| P1 | Life areas with wheel, ratings, targets, snapshots and history | Done — `Plan → Life areas` |
| P1 | Goal types, priority, difficulty, effort, start date, pause, parent goal, life-area link | Done — goal modal and cards |
| P1 | Goal health with public rules; recovery plan (deadline move, pause, smaller scope); milestone dates and dependencies; goal-linked tasks | Done — Goals page, `goalLogic.ts` |
| P1 | Quarterly planning (3 priorities, milestones, habit focus, expected workload, review) | Done — `Plan → Quarter` |
| P1 | Monthly planning (priorities, measurable targets, habit focus, constraints, events, month-end review, planned vs actual) | Done — `Plan → Month` |
| P1 | Weekly planning (top three, notes, previous-week accomplishments, unfinished tasks, goal progress, upcoming deadlines, workload vs available time, add task to a day) | Done — `Plan → Week` |
| P1 | Daily shutdown on Today | Done — optional 5-question card |
| P2 | Consistency engine: habit, goal, execution, focus dimensions; 7/30/90/quarter/year ranges; comparisons | Done — `insightsLogic` separate `consistencyLogic.ts`, `Insights → Consistency` |
| P2 | Recovery workflow: gap detection, minimum versions, overdue tasks moved/cancelled, quiet-goal list | Done — Today banner and Insights card |
| P2 | Minimum vs full vs partial vs missed vs excused vs recovery days | Done |
| P2 | Goal attention (14+ days without action) | Done |
| P3 | Design layer: liquid glass cards, refined dark palette, accent colours, depth, motion with reduced-motion respect | Done — `src/styles-v4.css` |
| P3 | Charts: layered area chart with hover tooltips and draw animation, life-balance radar, dimensional bars | Done — `src/components/charts.tsx` |
| P4 | Personal growth profile (working hours, available minutes, energy pattern, planning style, focus target) | Done — Settings |
| P4 | Future-self letters (sealed until open date) | Done — Journal-style reflection space on `Plan → Year vision` |
| P4 | Life timeline on Year page | Done |
| P5 | Tests, build, browser QA, docs, preview deploy | Done |

Deliberately not built (honest limits): smart auto-scheduler that moves tasks, backend sync, push notifications, AI features, offline service worker, separate drag-and-drop timeline.

---

## 4. Architecture changes

- **State version 4** (`STATE_VERSION = 4`), same storage key `northlight-2027-v1`. `normaliseState` upgrades v1–v3 in place and never drops existing records. Data saved by older versions receives empty v4 records (no sample content is mixed into real user data); tasks are now validated through `cleanTasks`.
- New `PlannerState` fields: `visions`, `lifeAreas`, `lifeHistory`, `quarterPlans`, `monthPlans`, `weekPlans`, `shutdowns`, `letters`, `profile`.
- Extended records (all optional): `Goal` (year, priority, difficulty, effortHours, lifeAreaId, startDate, paused, parentId, goalType), `Milestone` (dueDate, dependsOn, doneDate), `Task` (goalId, dueDate, energy, cancelled, doneDate, movedCount), `Habit` (stretchTarget, difficulty), `PlannerSettings` (planYear, accent, reducedMotion, dashboardLayout).
- New pure modules: `src/goalLogic.ts` (extended: health, recovery, dependencies), `src/consistencyLogic.ts`, `src/planLogic.ts`. New UI: `src/pages/PlanPage.tsx`, `src/components/charts.tsx`, `src/components/ConsistencyPanel.tsx`, `src/styles-v4.css`.
- `mergeStates` merges all new records by id/date; backup summary and CSV exports include the new task and goal fields.
- Accent and reduced-motion choices are applied as `data-accent` and `data-motion` on `<html>` from the store.

### Rules the user can check

- **Goal health**: completed if 100%; paused if paused; overdue if past deadline and under 100%; not started before start date; otherwise expected % = share of the goal period elapsed. `pct ≥ expected − 10` on track, `≥ expected − 25` needs attention, else at risk. Pace per week = remaining % ÷ weeks left.
- **Habit consistency**: done ÷ scheduled elapsed days. Full target, minimum-only, partial, missed, rest/excused and recovery days are shown separately. Unscheduled days never count.
- **Execution consistency**: completed ÷ planned (cancelled tasks excluded). Overdue and rescheduled are separate counts.
- **Focus consistency**: sessions vs planned sessions from the profile weekly target; minutes split at local midnight.
- **Recovery**: turns on after 3+ days without activity or 5+ overdue tasks; minimum chips write the minimum target, never the full target.

---

## 5. Data safety

- Existing v1/v2/v3 data migrates to v4; tested with a v3 fixture.
- Bad records are dropped, invalid dates and dangling milestone dependencies are removed, self-parent goals are removed, numbers are clamped.
- Import preview shows counts including letters and shutdowns. Merge keeps current records and adds imported ones; Replace asks for confirmation.
- No new network calls. Google Fonts are the only external request, as before.

---

## 6. Verification (exact results)

- `npx tsc --noEmit`: pass.
- `npx vitest run`: 5 files, 90 tests passed (67 existing + 23 new in `src/__tests__/v4-planning.test.ts`).
- `npm run build`: pass, no warnings.
- Browser QA on the dev server (see `docs/screenshots/v4-*.png`):
  - All 10 pages render at 1440 px with no console errors and no horizontal overflow.
  - Dark theme, accent switch (violet) and reduced-motion attribute verified.
  - 20 mobile checks (10 pages × 390 px and 360 px): no horizontal overflow; 9 nav items fit without clipped labels.
  - Plan: vision edit survives reload, letter opens, life rating and snapshot save, quarter priority/habit/expected hours, month target add, week task add (due date, minutes, goal link, energy) and workload update, previous-week accomplishments and unfinished tasks.
  - Goals: new numeric goal saved with year 2028, priority, effort and type; recovery panel for overdue goal; pause and resume; move deadline; dependency blocks a step with a clear message and writes nothing; linked task added.
  - Today: daily shutdown saved and shown after reload; task completion writes `doneDate`; goal tag shown.
  - Insights → Consistency: four dimension cards, two charts, formulas; overdue task "Move to today" sets due date to today and counts a move; "Cancel" removes the task from active lists.
  - Recovery banner appears after a 5-day gap and a minimum chip writes the minimum value (2 pages) for today.
- Could not reproduce a real midnight clock change in the browser; covered by the existing unit tests for midnight split and date ranges.
- The preview deploy was verified with fresh storage (see handover message for URL).

---

## 6a. V4.1 improvements (autonomous pass)

- Code splitting: routes are now lazy-loaded; main bundle dropped from ~424 KB to ~106 KB.
- Multi-year: removed hardcoded 2027 from `yearStatus`, Calendar home key, Insights goal habit window and Goals/Year display text; they follow the plan year or current year.
- Focus analytics: `focusRangeTotals` no longer reports a fake `longestSession: 0`; the field was removed from the return type and no caller used it.
- Goal completion experience: `completedAt` (first day at 100%) and `completionReflection` fields added to `Goal` and sanitised; Goals page backfills the date once and shows a completion card with step/habit/task counts and a reflection box.
- Goal health, recovery, milestone dependency blocking and linked tasks were re-verified in the browser.

## 7. Remaining limitations

- No background notifications, no push, no service worker; reminders fire only while a tab is open (unchanged).
- No cloud sync or accounts; data is per browser profile.
- Goal health is time-based and simple by design; it does not predict outcomes. Numeric velocity only uses logged updates.
- Habits have a `stretchTarget` type field for future use, but the UI does not edit it yet; minimum and full targets are editable in the existing habit form.
- Weekly workload uses task estimates and the profile's free minutes per day; it does not know calendar blocks or meeting length in minutes from the calendar (events have a start time only).
- Quarterly expected hours compare only with focus timer minutes, and the UI says so.
- Life-area snapshots replace the same day's snapshot; history is capped at 120 entries.
- Dashboard layout setting exists in the schema but is not exposed in Settings (no dead control in the UI).
- No drag-and-drop reordering of milestones or tasks.
