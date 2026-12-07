# Batch 4b-2: Date poll + Mix tables — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A host can offer up to 3 other dates for a game and let members and Mahj Night guests tick which work, then move the game (alerting and emailing everyone) or keep it; and on a group game a host can get a balanced, experience-mixed table seating and apply it in one step.

**Architecture:** The poll is two tables hanging off `events` (options and votes), read and written only through security-definer RPCs; guests reach it through new `mahj-night` actions with the RSVP rate limit. Choosing a date reuses `update_event` (so series overrides and the "Updated" tag come for free), sends a new `event_date_moved` outbox alert to booked members, and queues one email per yes/maybe RSVP that the `night-followup` cron sends. Mix tables is a pure `suggestReseat` in `lib/` plus one organizer-only RPC, `apply_table_plan`, that applies a whole arrangement atomically.

**Tech Stack:** Expo Router + React Native Web, Supabase (Postgres 15, pgTAP, pg_cron), Deno edge functions, vitest, Playwright visual tests.

**Spec:** `docs/superpowers/specs/2026-12-05-batch-4b-group-rhythm-design.md` (§3 Date poll, §4 Mix tables, "Notifications added"). Read it first; this plan does not repeat its reasoning.

## Global Constraints

- Branch `feat/pivot-batch-4b2-dates-tables`, cut from `feat/pivot-batch-4b-group-rhythm` (4b-1, PR #103, still open — the spec allows stacking). The PR targets `feat/pivot-batch-4b-group-rhythm`; once #103 merges, retarget it to `main`.
- Stage files by explicit path only. Never commit `CLAUDE.md`, `docs/product-brief.md` or `social media assets/`.
- Linen & Jade: `docs/design/RULES.md`; `lib/design-drift.test.ts` must pass and its baseline may only shrink. Nothing under 16px. One terracotta filled element per screen (a sheet counts as its own screen). `type.heading` (DM Serif Display) never bold.
- No prettier — hand-format to match surrounding code.
- RLS stays as strict as today. New tables: RLS on, all privileges revoked from `public, anon, authenticated`; reads and writes only through definer functions. Nothing granted to anon; guest access only via service-role calls from `mahj-night`.
- Never show a home address on a public page. Guest voter names are never shown to other guests (counts only).
- Times: the app sends club-local date (`YYYY-MM-DD`) + wall time (`HH:MM`); SQL converts with `(date + time) at time zone clubs.timezone`, as `create_event`/`update_event` do.
- Migration timestamps in this PR: `20261206090000`–`20261206110000`.
- Unit tests: `npx vitest run <path>`. Deno function tests: as the existing `__tests__` (vitest picks them up). DB tests: `npm run test:db` (local; afterwards `npx supabase db reset --local`). Types: `npx tsc --noEmit`.
- Copy fixed by the spec: "Offer other dates", "Which dates work for you?", "Move to <date>", "Keep <date>", "Mix tables", "Not enough experienced players for every table", "Shuffle again", "Use this seating", "Never mind". Builder's copy (this plan): see each task.

## Review Focus

1. **The poll moves a game that has a host-turn ask, standing seats or a series** — moving goes through `update_event`, so the occurrence is recorded as an override and the existing `events` triggers (host ask refresh) still fire; bookings are untouched. (Task 2 test `move_series_occurrence_records_override_and_keeps_bookings`.)
2. **A guest votes twice from the same device, or from a new device with the same name** — the secret replaces that guest's ticks; without the secret a new voter row is made (names are not identity). (Task 3 test `guest_revote_with_secret_replaces_ticks`.)
3. **The earliest date passes while the poll is open** — the poll disappears for everyone and choosing raises `poll_closed`; a past option can never be moved to. (Task 1 test `poll_hidden_once_earliest_option_passed`, Task 2 test `cannot_move_to_past_option`.)
4. **Seating changed between suggesting and applying** (someone left, joined, or the host moved someone) — `apply_table_plan` refuses as a whole with `seating_changed` and nothing moves; the sheet fetches fresh seating and re-suggests. (Task 7 test `plan_refused_when_seating_changed`, Task 9 test `refetches_on_seating_changed`.)
5. **Two full tables swap players, and a table holds a held invite** — the swap applies; a held invite's seat counts against its table's capacity in the final check. (Task 7 tests `full_tables_swap_applies`, `held_invite_counts_against_capacity`.)

---

## File Structure

**Migrations**
- `supabase/migrations/20261206090000_outbox_kind_event_date_moved.sql` — `alter type outbox_kind add value 'event_date_moved'` (own file).
- `supabase/migrations/20261206100000_date_poll.sql` — tables `event_date_options`, `event_date_votes`, `event_date_moves`, `date_move_emails`; member/host RPCs; public (service-role) RPCs; email drain RPCs.
- `supabase/migrations/20261206110000_apply_table_plan.sql` — `apply_table_plan`.

**pgTAP** (`supabase/tests/database/fixtures/`)
- `date_poll.test.sql`, `date_poll_public.test.sql`, `apply_table_plan.test.sql`; `portable/grants.test.sql` updated.

**Edge functions**
- `supabase/functions/mahj-night/logic.ts`, `index.ts` (+ `__tests__/logic.test.ts`) — GET adds `date_poll`; POST `action: 'vote_dates'`.
- `supabase/functions/night-followup/index.ts`, `logic.ts` (+ test) — drains `date_move_emails`.
- `supabase/functions/deliver-notifications/types.ts`, `templates/bodies.ts` (+ `__tests__/render.test.ts`) — `event_date_moved`.

**App**
- `lib/date-poll.ts` (+ test) — types, RPC wrappers, labels, vote-secret storage.
- `lib/reseat.ts` (+ test) — `suggestReseat`.
- `lib/bookings.ts` — `applyTablePlan` wrapper.
- `lib/mahj-nights.ts` — `EventPage.date_poll`, `voteDatesAsGuest`.
- `lib/notifications.ts` (+ test), `lib/schema-contract.test.ts`, `lib/bookings.test.ts` (error-message allowlist).
- `components/game/DatePollCard.tsx`, `components/game/OfferDatesSheet.tsx`, `components/game/MixTablesSheet.tsx` (tests in `components/game/__tests__/`).
- `app/clubs/[id]/events/[eventId]/index.tsx` — mounts the poll card, the offer sheet, the Mix tables button and sheet.
- `app/e/[token].tsx` — mounts `DatePollCard` for guests.
- `e2e/visual.spec.ts` — new baselines.

---

### Task 1: Date poll schema, offering, voting, reading (members)

**Files:**
- Create: `supabase/migrations/20261206090000_outbox_kind_event_date_moved.sql`, `supabase/migrations/20261206100000_date_poll.sql`
- Test: `supabase/tests/database/fixtures/date_poll.test.sql`; Modify `supabase/tests/database/fixtures/portable/grants.test.sql`

**Interfaces:**
- Produces (SQL):
  - `event_date_options (id uuid pk, event_id uuid not null → events on delete cascade, starts_at timestamptz not null, created_at)`, unique `(event_id, starts_at)`.
  - `event_date_votes (id uuid pk, event_id uuid not null → events cascade, option_id uuid null → event_date_options cascade, voter_profile_id uuid null → profiles on delete cascade, voter_name text null (1–80 chars trimmed), voter_secret text null, created_at)`; check exactly one of `voter_profile_id` / `voter_secret` is set, and `voter_name` is set iff `voter_secret` is; unique index on `(event_id, coalesce(option_id, '00000000-0000-0000-0000-000000000000'), coalesce(voter_profile_id::text, voter_secret))`. `option_id null` = the game's current date.
  - `offer_event_dates(target_event uuid, options jsonb) returns void` — `options` is `[{"date":"YYYY-MM-DD","time":"HH:MM"}, …]`. Organizer only (`assert_club_organizer`). Raises: `'poll_open'` if options already exist; `'invalid_options'` unless 1–3 entries, every computed start is `> now()`, all distinct, and none equal the current `starts_at`; `'a cancelled event cannot be edited'` (`42501`, as `update_event`) for a cancelled game; `'this game has already started'` if `starts_at <= now()`.
  - `vote_event_dates(target_event uuid, current_works boolean, option_ids uuid[]) returns void` — caller must be an active member (`is_club_member`) of the game's club. Replaces all of the caller's votes for this event. Raises `'poll_closed'` when `event_date_poll` would return null; `'no such option'` for an option of another event.
  - `event_date_poll(target_event uuid) returns jsonb` (stable, definer, granted to authenticated; returns null unless caller is a member) — null when there are no options, the game is cancelled, or the earliest of {current start, option starts} is `<= now()`. Else `{"options":[{"id":null,"starts_at":…,"count":n,"mine":bool}, {"id":"…","starts_at":…,"count":n,"mine":bool}, …]}`, current date first, then options by `starts_at`. `count` counts members and guests.
  - Internal helper `date_poll_json(target_event uuid, me uuid, my_secret text) returns jsonb` that both `event_date_poll` and the public read (Task 3) call; revoked from everyone.

- [ ] **Step 1: Write the failing pgTAP tests** in `date_poll.test.sql`, following `standing_seats.test.sql`'s fixture style: `offer_requires_organizer`, `offer_validates_options` (0 options, 4 options, a past one, a duplicate, one equal to the current date → `invalid_options`), `offer_refused_while_poll_open`, `member_vote_replaces_previous_ticks`, `non_member_cannot_vote_or_read`, `poll_counts_and_mine` (two members + one guest row inserted directly → counts 2/1 as expected, `mine` true only for the caller's ticks), `poll_hidden_once_earliest_option_passed` (update the option's `starts_at` into the past as postgres → `event_date_poll` null and `vote_event_dates` raises `poll_closed`), `tables_closed_to_clients` (`select` on both tables as authenticated raises permission denied). Add the new functions to `portable/grants.test.sql`.
- [ ] **Step 2: Run** `npm run test:db` — Expected: the new file fails (functions missing).
- [ ] **Step 3: Write the two migrations.** RLS on and privileges revoked on both tables; grants: `offer_event_dates`, `vote_event_dates`, `event_date_poll` to authenticated only.
- [ ] **Step 4: Run** `npm run test:db` — Expected: all pass. Then `npx supabase db reset --local`.
- [ ] **Step 5: Commit** — `feat(date-poll): offer, vote and read a game's date poll`.

### Task 2: Choosing a date (move or keep), member alerts, guest email queue

**Files:**
- Modify: `supabase/migrations/20261206100000_date_poll.sql`
- Test: `supabase/tests/database/fixtures/date_poll.test.sql`; `portable/grants.test.sql`

**Interfaces:**
- Consumes: Task 1 tables; existing `update_event(target_event, …, new_date date, new_start_time time, …)`.
- Produces (SQL):
  - `event_date_moves (id bigint identity pk, event_id uuid → events cascade, moved_by uuid → profiles on delete set null, from_starts_at, to_starts_at timestamptz, moved_at timestamptz default now())`.
  - `date_move_emails (id bigint identity pk, rsvp_id uuid → event_rsvps cascade, move_id bigint → event_date_moves cascade, sent_at timestamptz null)`, unique `(rsvp_id, move_id)`.
  - `choose_event_date(target_event uuid, target_option uuid) returns void` — organizer only. `target_option null` = keep the current date: deletes the options (votes cascade), nothing else. Otherwise: raises `'poll_closed'` if the poll is closed (Task 1's rule), `'no such option'` if the option isn't this event's, `'too_many_moves'` if this event already has 3 `event_date_moves` rows with `moved_at > now() - interval '1 day'`. Then converts the option's `starts_at` to club-local date + time and calls `update_event(target_event, new_date => …, new_start_time => …)` (duration kept by `update_event`); inserts an `event_date_moves` row; deletes the options; inserts one `event_date_moved` outbox row per distinct `profile_id` of this event's bookings in status `confirmed`, `waitlisted` or `invited`, excluding the caller, with payload `{"event_id", "starts_at": <new>, "from_starts_at": <old>}` and dedupe key `'event_date_moved:' || event_id || ':' || move_id || ':' || profile_id`; for a `mahj_night` event, deletes unsent `date_move_emails` rows of this event's RSVPs and inserts one row per RSVP with status `going` or `maybe` for this move.
  - `due_date_move_emails() returns jsonb` (service_role only) — unsent rows joined to RSVP name, email, secret, link token, title, host first name (as `event_page` derives it), new `starts_at`, club timezone, `public_area`; `[{id, name, email, secret, token, title, host_first_name, starts_at, timezone, area}]`.
  - `mark_date_move_email_sent(email_id bigint) returns void` (service_role only).

- [ ] **Step 1: Write failing tests:** `keep_closes_poll_without_moving`, `move_changes_start_keeps_duration`, `move_series_occurrence_records_override_and_keeps_bookings` (series game with a confirmed booking and a standing seat → `overrides` contains the start field as `update_event` writes it, booking still confirmed), `move_alerts_booked_members_not_caller` (confirmed + waitlisted + invited get one row each; a cancelled booking and the host don't), `move_queues_emails_for_going_and_maybe_only`, `second_move_replaces_unsent_email` (one unsent row per RSVP after two moves), `fourth_move_in_a_day_refused` (`too_many_moves`), `cannot_move_to_past_option` (`poll_closed`), `choose_requires_organizer`, `email_drain_is_service_role_only`.
- [ ] **Step 2: Run** `npm run test:db` — Expected: new tests fail.
- [ ] **Step 3: Implement** in the same migration file (it is not yet on any database). Grants: `choose_event_date` to authenticated; `due_date_move_emails`, `mark_date_move_email_sent` to service_role only.
- [ ] **Step 4: Run** `npm run test:db` — Expected: pass. `npx supabase db reset --local`.
- [ ] **Step 5: Commit** — `feat(date-poll): move or keep the date; alert members, queue guest emails`.

### Task 3: Guests vote on the public night page (SQL + `mahj-night`)

**Files:**
- Modify: `supabase/migrations/20261206100000_date_poll.sql`, `supabase/functions/mahj-night/logic.ts`, `supabase/functions/mahj-night/index.ts`
- Test: `supabase/tests/database/fixtures/date_poll_public.test.sql`, `supabase/functions/mahj-night/__tests__/logic.test.ts`

**Interfaces:**
- Consumes: Task 1 `date_poll_json`.
- Produces (SQL, service_role only):
  - `event_date_poll_public(token text, vote_secret text, viewer uuid) returns jsonb` — resolves the night as `event_page` does (event club with `link_token = token`, `kind = 'event'`, link enabled unless `viewer` is its host); returns `date_poll_json(...)` with `me = viewer` when the viewer is an active member, else `my_secret = vote_secret`; null when no night or no open poll.
  - `vote_event_dates_public(token text, current_works boolean, option_ids uuid[], voter_name text, vote_secret text, viewer uuid, client_ip text) returns jsonb` — same night lookup; raises `'not_found'`, `'poll_closed'`, `'invalid_name'` (trimmed 1–80, only when stored as a guest), and `'rate_limited'` using exactly `submit_rsvp`'s `rsvp_attempts` check and insert (same counts and window; copy them from `20261130100000_batch3_conversion.sql`). If `viewer` is an active member, votes as that profile (like `vote_event_dates`). Else: an existing `vote_secret` matching a row of this event replaces that guest's ticks (keeping their stored name if `voter_name` is blank); otherwise a new secret is generated the same way `event_rsvps.rsvp_secret` is. Returns `{"secret": <secret or null for a member>}`.
- Produces (function): GET response `page.date_poll` (from `event_date_poll_public`, query param `v` = vote secret, ≥20 chars else null; a failed read yields `null`, never breaks the page — same pattern as `warmUp`). POST `{ action: 'vote_dates', token, currentWorks, optionIds, name, secret? }` → `{ secret }` or `{ error }` via `rsvpError` (add `poll_closed` → 409 `'poll_closed'`).
- `parseVoteDatesRequest(body: unknown): { token: string; currentWorks: boolean; optionIds: string[]; name: string; secret: string | null } | null` in `logic.ts` — token 20–100 chars; `optionIds` an array of ≤3 uuid-shaped strings; `name` a string ≤80 (may be empty only when the caller sends a secret or is signed in — the SQL decides; here just length); `currentWorks` boolean.

- [ ] **Step 1: Write failing tests.** pgTAP: `guest_vote_creates_secret_and_counts`, `guest_revote_with_secret_replaces_ticks`, `guest_without_secret_is_a_new_voter`, `signed_in_member_votes_as_profile`, `disabled_link_refuses`, `rate_limit_shared_with_rsvp` (fill `rsvp_attempts` to the limit for that IP → `rate_limited`), `public_read_hides_voter_names` (the returned json has no `voter_name` key anywhere). vitest: `parseVoteDatesRequest` accepts a valid body and rejects a short token, 4 option ids, a non-boolean `currentWorks`, an 81-char name; `rsvpError('poll_closed')` → `{ status: 409, error: 'poll_closed' }`.
- [ ] **Step 2: Run** `npm run test:db` and `npx vitest run supabase/functions/mahj-night` — Expected: fail.
- [ ] **Step 3: Implement** the SQL, `parseVoteDatesRequest`, the `rsvpError` case, the GET merge and the POST branch in `index.ts` (dispatch on `action` before the RSVP parse, like `wants_more`; pass `viewer` from `verifiedViewer` and `clientIp`).
- [ ] **Step 4: Run** both — Expected: pass. `npx supabase db reset --local`.
- [ ] **Step 5: Commit** — `feat(date-poll): guests vote on the night page`.

### Task 4: `event_date_moved` alert and guest email

**Files:**
- Modify: `supabase/functions/deliver-notifications/types.ts`, `templates/bodies.ts`; `lib/notifications.ts`; `supabase/functions/night-followup/index.ts`, `logic.ts`; `lib/schema-contract.test.ts` if it lists outbox kinds
- Test: `supabase/functions/deliver-notifications/__tests__/render.test.ts`, `lib/notifications.test.ts`, `supabase/functions/night-followup/__tests__/logic.test.ts`

**Interfaces:**
- Consumes: Task 2 payload `{event_id, starts_at, from_starts_at}`, `due_date_move_emails`, `mark_date_move_email_sent`.
- Produces: `buildDateMovedEmail(f: { name: string; title: string; hostFirstName: string; startsAt: string; timezone: string; area: string; link: string }): Body` in `night-followup/logic.ts` (reuse `formatWhen` and `eventLink` from `mahj-night/logic.ts` by import, as the shared code allows, or move them to `_shared` if an import across functions isn't the existing pattern — check how `night-followup` already gets `eventLink`).

Copy (builder's, existing voice):
- In-app/push (`lib/notifications.ts`, `bodies.ts`): title `"<Game title> has moved"`, body `"Now <Sat, Dec 13 at 7:00 pm>. Your seat is still yours."` (club timezone, the format the other event alerts use); routes to the game screen like `event_cancelled`.
- Email to members: same subject and headline as the title; paragraph as the body plus `"Can't make the new date? Open the game and tap Can't make it?"`.
- Guest email (`buildDateMovedEmail`): subject `"<Title> has moved to <when>"`; paragraphs `"Hi <First>,"`, `"<Host>'s <Title> has a new date: <when><in area>."`, `"Your RSVP still stands. If the new date doesn't work, use your link to change your answer."`; CTA `"Open your invite"` → the guest's own link; footer as the RSVP email's.

- [ ] **Step 1: Write failing tests:** render test for `event_date_moved` (subject, body text, link to the game); `lib/notifications` test for the alert text and route; `buildDateMovedEmail` test with and without `area` and host first name.
- [ ] **Step 2: Run** `npx vitest run supabase/functions lib/notifications.test.ts` — Expected: fail.
- [ ] **Step 3: Implement.** In `night-followup/index.ts`, after the existing morning-after loop, call `due_date_move_emails`, send each one directly, without `claim_rsvp_email_slot` (the per-move row is its own allowance, per the spec), `mark_date_move_email_sent` after each attempt (sent or failed — a failure is logged, same rule as the follow-up loop). A failure in the new loop never fails the morning-after loop and vice versa.
- [ ] **Step 4: Run** the tests, `npx tsc --noEmit` — Expected: pass.
- [ ] **Step 5: Commit** — `feat(date-poll): date-moved alert and guest email`.

### Task 5: Date poll on the game screen

**Files:**
- Create: `lib/date-poll.ts` (+ `lib/date-poll.test.ts`), `components/game/DatePollCard.tsx`, `components/game/OfferDatesSheet.tsx` (+ tests in `components/game/__tests__/`)
- Modify: `app/clubs/[id]/events/[eventId]/index.tsx`, `lib/bookings.test.ts` (error-message allowlist, if new messages are added through `bookingErrorMessage`)

**Interfaces:**
- Consumes: Tasks 1–2 RPCs.
- Produces:
  - `type DatePollOption = { id: string | null; starts_at: string; count: number; mine: boolean }`; `type DatePoll = { options: DatePollOption[] }`.
  - `fetchDatePoll(eventId: string): Promise<DatePoll | null | 'error'>`; `offerEventDates(eventId: string, options: { date: string; time: string }[]): Promise<{ error: string | null }>`; `voteEventDates(eventId: string, currentWorks: boolean, optionIds: string[]): Promise<{ error: string | null }>`; `chooseEventDate(eventId: string, optionId: string | null): Promise<{ error: string | null }>`.
  - `datePollErrorMessage(code: string): string` — `poll_open` → "There's already a date poll on this game.", `invalid_options` → "Pick dates in the future that differ from each other and from the current date.", `poll_closed` → "This poll has closed.", `too_many_moves` → "You've moved this game 3 times today. Try again tomorrow.", else `GENERIC_ERROR`.
  - `optionLabel(startsAt: string, timezone: string): string` — "Sat, Dec 13 · 7:00 pm" (reuse the screen's `formatEventDate`/`formatEventTime` style).
  - `DatePollCard` props: `{ poll: DatePoll; timezone: string; mode: 'host' | 'voter'; onSave: (currentWorks: boolean, optionIds: string[]) => void; onChoose?: (optionId: string | null) => void; needsName?: boolean; name?: string; onNameChange?: (name: string) => void; busy: boolean }`.
  - `OfferDatesSheet` props: `{ visible: boolean; timezone: string; currentStartsAt: string; onSubmit: (options: { date: string; time: string }[]) => void; onClose: () => void; busy: boolean }`.

UI (builder's calls, Linen & Jade):
- Entry point: game screen, organizer only, game not cancelled and not started, no poll open → a ghost/secondary button "Offer other dates" under the facts card. Not in the edit form (the poll is something the group sees, not a field).
- `OfferDatesSheet`: title "Offer other dates"; helper "Your current date stays as the first choice."; one `DateField` + `TimeField` row (the `StartTimeRow` pattern from `app/clubs/[id]/events/new.tsx`, `minimum` = today), "Add another date" up to 3 rows, remove link per extra row; primary "Start the poll"; ghost "Never mind".
- `DatePollCard` (card on `neutral-100` like the facts card): heading "Which dates work for you?"; one row per option: label, "Current date" tag on the first, a checkbox-style toggle (voter mode), and "<n> can make it". Voter mode: secondary "Save my dates" (disabled until changed). Host mode: same rows without toggles; each non-current row has a text link "Move to <Sat, Dec 13>", the current row has "Keep <Fri, Dec 12>"; Move asks first, inline like `GameFacts`' leave confirm: "Move the game to <label>? Everyone booked gets an alert, and guests get an email." with "Move it" / "Not yet". Keep closes the poll without asking.
- A host also votes? No — host mode only (builder's call: the host is choosing, not voting).
- Refresh the poll and the game after save/choose.

- [ ] **Step 1: Write failing tests:** `lib/date-poll.test.ts` (wrappers send the right RPC args; `datePollErrorMessage` maps each code; `optionLabel` in two timezones); `DatePollCard` tests (voter toggles and saves the right ids incl. `currentWorks`; host sees Move/Keep and no toggles; Move confirms before calling `onChoose`; counts render); `OfferDatesSheet` tests (adds up to 3 rows then hides "Add another date"; submits `{date,time}` pairs).
- [ ] **Step 2: Run** `npx vitest run lib/date-poll.test.ts components/game` — Expected: fail.
- [ ] **Step 3: Implement** and wire into the game screen (fetch with the other per-game reads; a fetch error shows nothing rather than an error banner).
- [ ] **Step 4: Run** the tests, `npx vitest run lib/design-drift.test.ts`, `npx tsc --noEmit` — Expected: pass.
- [ ] **Step 5: Commit** — `feat(date-poll): offer, vote and choose on the game screen`.

### Task 6: Date poll on the public night page

**Files:**
- Modify: `lib/mahj-nights.ts` (+ `lib/mahj-nights.test.ts`), `lib/date-poll.ts`, `app/e/[token].tsx`
- Test: `lib/mahj-nights.test.ts`, `app/__tests__/` (follow the existing `/e` screen test if there is one; else component-level only)

**Interfaces:**
- Consumes: Task 3 GET `page.date_poll`, POST `vote_dates`; Task 5 `DatePollCard`, `DatePoll`.
- Produces: `EventPage.date_poll?: DatePoll | null`; `fetchEventPage` sends the saved vote secret as `v`; `voteDatesAsGuest(input: { token: string; currentWorks: boolean; optionIds: string[]; name: string; secret: string | null }): Promise<{ secret: string | null } | { error: string }>`; `loadVoteSecret(token)`, `saveVoteSecret(token, secret)` in `lib/date-poll.ts` (AsyncStorage key distinct from the RSVP secret's).

UI: on `/e/[token]`, for `public` and `guest` tiers, show `DatePollCard` in voter mode above the RSVP form when `date_poll` is present. `needsName` when there is no saved vote secret, no RSVP name on the page (`my_rsvp`) and the viewer isn't signed in; prefill the name from `my_rsvp.name`. Host tier: show the card in voter mode? No — host tier sees a one-line note "Your date poll is open. Choose a date from the game screen." with the existing "Open game" action (builder's call: choosing lives in one place). Errors via `rsvpErrorMessage` plus `poll_closed`.

- [ ] **Step 1: Write failing tests:** `voteDatesAsGuest` posts the body shape from Task 3 and stores nothing itself; `fetchEventPage` adds `v` only when a secret is saved; error mapping for `poll_closed` and `rate_limited`.
- [ ] **Step 2: Run** `npx vitest run lib/mahj-nights.test.ts lib/date-poll.test.ts` — Expected: fail.
- [ ] **Step 3: Implement**; after a successful vote save the returned secret and refetch the page.
- [ ] **Step 4: Run** tests and `npx tsc --noEmit` — Expected: pass.
- [ ] **Step 5: Commit** — `feat(date-poll): guests vote on the night page`.

### Task 7: `apply_table_plan` (database)

**Files:**
- Create: `supabase/migrations/20261206110000_apply_table_plan.sql`
- Test: `supabase/tests/database/fixtures/apply_table_plan.test.sql`; `portable/grants.test.sql`

**Interfaces:**
- Produces: `apply_table_plan(target_event uuid, moves jsonb) returns void`, granted to authenticated. `moves` = `[{"booking": uuid, "from": uuid, "to": uuid}, …]`.
  - Organizer of the game's club (`assert_club_organizer`); `event_type = 'regular'`, not cancelled, `ends_at > now()`, `seating_mode = 'assigned_tables'` — else raise with the same messages/errcodes `place_booking` uses where one exists (`'this game has already ended'`), `'not a group game'` (`42501`) for a Mahj Night.
  - Locks the event row `for update`. The plan must name exactly the set of this event's `confirmed` bookings whose `event_table_id` is not null, each with `from` equal to its current table; otherwise raise `'seating_changed'` (`40001`). Every `to` must be a table of this event (`'no such table'`, `42501`).
  - Final check per table: (plan bookings with `to` = table) + (this table's `invited` bookings with `invite_holds_seat`) `<= capacity`, else `'table full'` (`23514`). Unplaced confirmed bookings are not touched.
  - Updates every booking's `event_table_id` in one statement, then `perform promote_waitlist(target_event)`.

- [ ] **Step 1: Write failing tests:** `organizer_only`, `full_tables_swap_applies` (two 4-seat tables, full, swap one player each), `plan_refused_when_seating_changed` (a missing booking, an extra booking, a wrong `from` → each `seating_changed`, nothing moved), `held_invite_counts_against_capacity`, `refused_on_mahj_night_and_open_seating_and_ended_game`, `unplaced_bookings_untouched`, `foreign_table_refused`.
- [ ] **Step 2: Run** `npm run test:db` — Expected: fail.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm run test:db` — Expected: pass. `npx supabase db reset --local`.
- [ ] **Step 5: Commit** — `feat(mix-tables): apply a whole table plan at once`.

### Task 8: `suggestReseat`

**Files:**
- Create: `lib/reseat.ts`, `lib/reseat.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export type ReseatTable = { id: string; label: string; capacity: number; held: number }; // held = held-invite seats at this table
  export type ReseatPlayer = { bookingId: string; groupId: string; name: string; skill: SkillLevel | null; tableId: string };
  export type ReseatPlan = {
    tables: { tableId: string; bookingIds: string[] }[]; // same order as input tables
    moved: string[];            // bookingIds whose table changed
    enoughExperienced: boolean; // false when experienced units < tables
  };
  export function suggestReseat(
    tables: ReseatTable[],
    players: ReseatPlayer[],
    opts?: { keepPlaces?: boolean; random?: () => number },
  ): ReseatPlan;
  ```
- Rules (spec §4; tie-breaking is the builder's call, fixed here): a *unit* is all players sharing a `groupId`; it is experienced if any member's `skill` is `intermediate` or `advanced`. Room at a table = `capacity - held`. Target sizes: spread the total players over the tables as evenly as room allows (sizes differ by at most one where room and unit sizes permit). Pass 1: for each table in input order, if no experienced unit is assigned yet, assign one that fits — with `keepPlaces` (default `true`) prefer one already at that table, else pick using `random`. Pass 2: place remaining units largest first; with `keepPlaces`, keep a unit at its current table while that table is under target, else put it on the table furthest under target (ties by `random`). If a unit fits nowhere under target, place it where it fits by room. If no valid arrangement is found, return the current arrangement with `moved: []`. `opts.random` defaults to `Math.random`. "Shuffle again" calls it with `keepPlaces: false` and a fresh random.

- [ ] **Step 1: Write failing tests** (seeded `random`): `one_experienced_per_table_when_possible`; `booked_together_stay_together`; `balances_sizes` (7 players on two 4-seat tables → 4/3 or 3/4); `keeps_places_when_already_good` (a valid current seating → `moved` empty); `not_enough_experienced_flagged_and_still_balanced`; `respects_held_seats`; `shuffle_differs_from_current` (with `keepPlaces: false` and two different seeds, at least one result differs from the input arrangement for a 8-player, 2-table case); `never_exceeds_room` (property-style loop over 50 seeded random inputs: every table's count `<= room`, every player placed exactly once, groups intact).
- [ ] **Step 2: Run** `npx vitest run lib/reseat.test.ts` — Expected: fail.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — Expected: pass.
- [ ] **Step 5: Commit** — `feat(mix-tables): suggest a balanced, mixed seating`.

### Task 9: Mix tables on the game screen

**Files:**
- Create: `components/game/MixTablesSheet.tsx` (+ `components/game/__tests__/MixTablesSheet.test.tsx`)
- Modify: `lib/bookings.ts` (+ test), `app/clubs/[id]/events/[eventId]/index.tsx`

**Interfaces:**
- Consumes: Task 7 RPC; Task 8 `suggestReseat`; screen state `tables: EventTable[]`, `seating: SeatOccupant[]`.
- Produces: `applyTablePlan(eventId: string, moves: { booking: string; from: string; to: string }[]): Promise<{ error: string | null; changed: boolean }>` (`changed` true when the server said `seating_changed`); `MixTablesSheet` props `{ visible: boolean; tables: ReseatTable[]; players: ReseatPlayer[]; onApply: (plan: ReseatPlan) => void; onClose: () => void; busy: boolean; error: string | null }`.

UI: "Mix tables" (secondary button) in the tables section header, shown when: organizer, `event_type === 'regular'`, assigned-tables seating, `tables.length >= 2`, at least 2 confirmed bookings with a table, game not cancelled and `ends_at > now`. Sheet: title "Mix tables"; when `!enoughExperienced`, the line "Not enough experienced players for every table"; one block per table (label, then names, each moved name followed by a muted "moved" tag); primary "Use this seating" (disabled when nothing moved), secondary "Shuffle again", ghost "Never mind". On `changed`: refetch seating and tables, re-suggest, and show "Seating changed while you were looking. Here's a fresh suggestion." On success: close and refetch.

- [ ] **Step 1: Write failing tests:** `applyTablePlan` sends `{ target_event, moves }` and maps `seating_changed`; sheet renders tables and "moved" tags, Shuffle again calls `suggestReseat` with `keepPlaces: false`, Use this seating passes the plan, `refetches_on_seating_changed` (screen-level test if the screen has a test harness; otherwise test the sheet's `error` display and leave the refetch to the visual/QA step and say so in the report).
- [ ] **Step 2: Run** `npx vitest run lib/bookings.test.ts components/game` — Expected: fail.
- [ ] **Step 3: Implement** and wire into the screen.
- [ ] **Step 4: Run** tests, `npx vitest run lib/design-drift.test.ts`, `npx tsc --noEmit` — Expected: pass.
- [ ] **Step 5: Commit** — `feat(mix-tables): Mix tables sheet on the game screen`.

### Task 10: Visual baselines, full checks, QA Pass, dev, PR

**Files:**
- Modify: `e2e/visual.spec.ts` (+ new snapshots)

- [ ] **Step 1: Add visual tests** (fixture data via the existing seed helpers, cleaned up as the existing tests do): "event detail with a date poll (member)", "event detail with a date poll (host)", "offer other dates sheet", "night page with a date poll", "mix tables sheet". Mask run-dependent text with the global mask list.
- [ ] **Step 2: Run** with local Supabase env exported (`npx supabase status -o env`): `npx playwright test -g "date poll|other dates|mix tables" --update-snapshots`, open and look at each new PNG, then `npm run test:visual` — Expected: all pass, and report the exact pass/fail counts (any changed existing baseline must be explained, not just re-recorded).
- [ ] **Step 3: Full checks** — `npx tsc --noEmit`, `npx vitest run`, `npx supabase db reset --local && npm run test:db`, `npm run test:visual` all pass; then `npx supabase db reset --local`.
- [ ] **Step 4: QA Pass artifact** — per `CLAUDE.md`: read the live artifact; add a scenario (or steps) for offering dates, voting as a member, voting as a guest on the night page, moving and keeping, the 3-moves-a-day limit, and Mix tables (suggest, shuffle, apply, seating-changed). New `data-id`s only; update fractions and the footer total.
- [ ] **Step 5: Push to dev** — `npx supabase db push --project-ref rzutuhabxzcateutaojo --yes`; deploy `mahj-night`, `night-followup`, `deliver-notifications` with `npx supabase functions deploy <fn> --project-ref rzutuhabxzcateutaojo --yes`.
- [ ] **Step 6: Commit, push, open the PR** into `feat/pivot-batch-4b-group-rhythm` titled "Pivot batch 4b-2: date poll and Mix tables", body listing the prod deploy needs (migrations `20261206090000`–`20261206110000`; functions `mahj-night`, `night-followup`, `deliver-notifications`) and that it must be retargeted to `main` after #103 merges.
