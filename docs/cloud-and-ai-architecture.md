# Northlight — cloud sync and AI: architecture and limits

Status: **design only. Nothing in this document is built.** Northlight 2027 is a local-first browser app.
All planner data lives in `localStorage` under one key (`northlight-2027-v1`). There is no server,
no account, no telemetry and no network request for user data.

This note records how sync or AI could be added later without breaking the current promises.

## 1. Current data boundary

| Layer | File | Role |
| --- | --- | --- |
| State shape | `src/types.ts` | One versioned `PlannerState` (version 3) |
| Migration / cleaning | `src/stateSchema.ts` | `normaliseState()` turns v1/v2/v3 data into safe v3 data |
| Persistence | `src/store.tsx` | Reads and writes the single storage key on every change |
| Transfer | `src/dataTransfer.ts` | JSON backup, validation, merge, replace, CSV exports |
| Logic | `habitLogic`, `goalLogic`, `routineLogic`, `journalLogic`, `experimentLogic`, `focusLogic`, `insightsLogic`, `achievements`, `reminders` | Pure functions over the state |

Because every change goes through `normaliseState` and the logic modules are pure, a hosted
backend can be added behind the store without rewriting the pages.

## 2. Cloud sync option (not built)

What sync needs:

1. **Identity** — an email or passkey sign-in. This also decides the data owner and the legal
   basis (privacy policy, data export, delete account).
2. **Remote store** — one document per user, holding the same `PlannerState` JSON. A document
   database (for example a managed Postgres with a JSON column, or a hosted document store)
   fits the single-document shape better than separate tables per entity.
3. **Push and pull rules**
   - The app stays usable offline; writes go to `localStorage` first.
   - A sync pass sends the local state with a `revision` number and `updatedAt`.
   - If the remote `revision` is newer, the app pulls; if the local state changed, it pushes.
   - On a true conflict, use a **merge by record** pass (the same rules as "Merge" in Settings:
     keep both sides' records, newest `updatedAt` wins per record). Journal text conflicts must
     never be resolved silently; show both copies and let the user pick.
4. **Delete rules** — deleted items need tombstones, otherwise a pull re-creates them. v3 has no
   tombstones yet, so a sync layer must add them first.
5. **Secrets** — an auth provider and a database need project keys. Keys for a server-side proxy
   belong in the deployment environment, never in the browser bundle. A browser-only build can
   hold only public keys (for example a public Supabase anon key with row-level security).
6. **Journal** — journal entries are the most private part. If sync is added, offer a switch to
   keep the journal local, or encrypt it on the device before upload.

Until those exist, the honest statement is: **"Data stays in this browser. Use Settings → Export
to move it to another browser or device."**

## 3. AI option (not built)

Northlight shows **no AI features today**. Insights, experiments and achievements are plain
arithmetic over the user's own records. Nothing is generated, guessed or sent to a model.

If AI is added later, the rules that should hold:

- **Opt-in per action.** The user chooses the text to send (for example one journal entry or a
  list of habit names and numbers). Journal content is never sent by default.
- **No diagnosis, no therapy claims.** Prompts must avoid medical, mental-health or diagnostic
  output. Wording stays "a pattern in your records", like the existing insight cards.
- **Server-side proxy.** A browser app must not hold a model API key. A small proxy (for example
  a serverless function) keeps the key, adds rate limits and logs nothing of the payload.
- **Show the data used.** Every AI card should name the period and the records behind it, the
  same way the current insight cards show period, sample size and confidence.
- **Offline fallback.** The app must work fully with AI disabled or unreachable.

What AI would need to ship: a model provider key, a proxy endpoint, a privacy update, and a
clear cost limit per user. None of these are configured now, and none are required for the
current feature set.

## 4. Notifications limit

Reminders use the browser Notification API and run **only while a Northlight tab is open**. There
is no service worker, no push subscription and no server, so a closed app sends nothing. A true
background reminder needs a push service and a stored subscription, which is a cloud feature
(see above). The Settings page and the Reminders card say this in plain words.

## 5. Suggested next steps

1. Ship and use the local-first build. Collect feedback on which records matter most.
2. If sync is wanted: pick an auth + database provider, add tombstones and per-record
   `updatedAt` (goals and journal already have it; add it to habits, routines and logs), then
   build push/pull behind the existing store.
3. If AI is wanted: start with one narrow action (for example "summarise this week's facts in
   three sentences") behind a server proxy, with an explicit preview of the data sent.
