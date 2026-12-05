# Batch 4b-1: Rotating host + standing seats — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Groups can rotate hosting between members' homes, one game ask at a time, and members can claim standing seats on repeating games that book them in automatically.

**Architecture:** All rules live in Postgres (security-definer RPCs, triggers, RLS, pgTAP), following the existing bookings/series code. The app gets thin `lib/` wrappers and small components wired into the group settings, Members tab and game screen. One new alert kind (`host_turn`) flows through `notification_outbox` → `deliver-notifications` and the in-app Alerts list.

**Tech Stack:** Expo Router + React Native Web, Supabase (Postgres 15, pgTAP), Deno edge functions, vitest, Playwright visual tests.

**Spec:** `docs/superpowers/specs/2026-12-05-batch-4b-group-rhythm-design.md` (§1 Rotating host, §2 Standing seats). Read it first; this plan does not repeat its reasoning.

## Global Constraints

- Branch `feat/pivot-batch-4b-group-rhythm` (off `main`, already has the spec commit). One PR to `main`.
- Stage files by explicit path only. Never commit `CLAUDE.md`, `docs/product-brief.md` or `social media assets/`.
- Linen & Jade: `docs/design/RULES.md`; `lib/design-drift.test.ts` must pass and its baseline may only shrink. Nothing under 16px. One terracotta filled element per screen. `type.heading` (DM Serif Display) never bold.
- No prettier (no config in the repo) — hand-format to match surrounding code.
- RLS stays as strict as today; new tables are written only by security-definer functions. New public (anon) access: none in this PR.
- Never show a home address on a public Mahj Night page (only `public_area` / town, as now).
- Migration timestamps in this PR: `20261205090000`–`20261205120000`.
- Unit tests: `npx vitest run <path>`. DB tests: `npm run test:db` (local; reset afterwards with `npx supabase db reset --local`). Types: `npx tsc --noEmit`.
- Copy (exact, from the spec): "Hosts rotate", "Host rotation", "Add me to the rotation", "Whose house is next? <First>'s turn.", "<First>'s hosting", "Nobody's hosting yet", "Standing seats are full", "Give up my standing seat". Standing-seat button by series frequency: weekly → "Hold my seat every week", biweekly → "Hold my seat every other week", monthly_nth_weekday → "Hold my seat every month".

## Review Focus

1. **Several games materialized at once** — exactly one game (the soonest upcoming, unhosted, published one) has `host_asked_id`; exactly one `host_turn` alert is sent. (Task 2 test `one_ask_across_materialized_series`.)
2. **The asked game is cancelled or moved later** — the ask moves to the new soonest unhosted game; the cancelled game's ask is cleared. (Task 2 test `ask_moves_when_asked_game_cancelled`.)
3. **A member leaves the group or the rotation while asked** — the ask moves on to the next person; nobody outside the group is ever asked. (Task 2 test `ask_moves_when_asked_member_leaves`.)
4. **Claiming a standing seat when some future games are full** — booked where there is room, waitlisted where not, never over capacity; claiming twice is a no-op. (Task 6 test `claim_books_or_waitlists_each_future_game`.)
5. **Releasing a standing seat leaves hand-made bookings alone** — only `source = 'standing'` future bookings are cancelled; the waitlist is promoted for each. (Task 6 test `release_cancels_only_standing_bookings`.)

---

## File Structure

**Migrations**
- `supabase/migrations/20261205090000_outbox_kind_host_turn.sql` — `alter type outbox_kind add value 'host_turn'` (own file: a new enum value can't be used in the same transaction).
- `supabase/migrations/20261205100000_host_rotation.sql` — `clubs.hosts_rotate`, `host_rotation` table, `events.host_asked_id/host_id/host_passed_ids`, column guard, member/organizer rotation RPCs.
- `supabase/migrations/20261205110000_host_turn_asks.sql` — `refresh_host_ask`, triggers, `answer_host_turn`, `assign_host_ask`.
- `supabase/migrations/20261205120000_standing_seats.sql` — `standing_seats`, `bookings.source`, limit/claim/release RPCs, `book_standing_seat`, occurrence trigger, series-ended trigger.

**pgTAP** (`supabase/tests/database/fixtures/`)
- `host_rotation.test.sql`, `host_turn_asks.test.sql`, `standing_seats.test.sql`.

**App**
- `lib/host-rotation.ts` (+ `.test.ts`) — RPC wrappers and `nextAskLabel` helpers.
- `lib/standing-seats.ts` (+ `.test.ts`) — RPC wrappers, `standingSeatLabel(frequency)`.
- `lib/clubs.ts` — `hosts_rotate` on `Club` and `CLUB_COLUMNS`.
- `lib/events.ts` — `host_asked_id`, `host_id` on the game type and its select list.
- `lib/notifications.ts` (+ test) — `host_turn` alert text and route.
- `supabase/functions/deliver-notifications/types.ts`, `templates/bodies.ts` (+ `__tests__/render.test.ts`) — `host_turn` email/push.
- `components/hub/HostRotationSection.tsx` (+ test) — Members tab section.
- `components/hub/HomePlaceSheet.tsx` (+ test) — save/edit "my place".
- `components/game/HostTurnCard.tsx` (+ test) — the ask on the game screen.
- `components/game/StandingSeatRow.tsx` (+ test) — claim/release on the game screen.
- `app/clubs/[id]/settings.tsx` — "Hosts rotate" toggle.
- `app/clubs/[id]/(hub)/members.tsx` — mounts `HostRotationSection`.
- `app/clubs/[id]/events/[eventId]/index.tsx` — mounts `HostTurnCard`, `StandingSeatRow`; facts place row shows "<First>'s hosting".
- `e2e/visual.spec.ts` — baselines for the new screens.

---

### Task 1: Rotation schema and rotation RPCs

**Files:**
- Create: `supabase/migrations/20261205090000_outbox_kind_host_turn.sql`, `supabase/migrations/20261205100000_host_rotation.sql`
- Create: `supabase/tests/database/fixtures/host_rotation.test.sql`
- Modify: `supabase/tests/database/portable/grants.test.sql` if it enumerates function grants (follow its pattern for the new functions)

**Interfaces:**
- Produces (SQL):
  - `clubs.hosts_rotate boolean not null default false`
  - `host_rotation(club_id uuid, profile_id uuid, position int not null, venue_id uuid not null references venues, added_at timestamptz default now())`, PK `(club_id, profile_id)`, unique `(club_id, position) deferrable initially deferred`. RLS: select for `is_club_member(club_id)`; no insert/update/delete policies.
  - `events.host_asked_id uuid null references profiles`, `events.host_id uuid null references profiles`, `events.host_passed_ids uuid[] not null default '{}'`. A BEFORE UPDATE guard rejects changes to these three columns unless made inside the definer functions — copy the pattern of the kind/theme guard in `20261128100000_*.sql` (a transaction-local setting the definer functions set).
  - `set_hosts_rotate(target_club uuid, enabled boolean) returns void` — organizer only (`assert_club_organizer`).
  - `join_host_rotation(target_club uuid, place_name text, address_line text, locality text) returns uuid` — member only; creates a `venues` row (`added_by_club_id = target_club`, `visibility = 'club'`, `created_by = auth.uid()`), appends at `max(position)+1`; returns venue id. Already in rotation → `23505`.
  - `update_my_home_place(target_club uuid, place_name text, address_line text, locality text) returns void` — updates the caller's rotation venue.
  - `leave_host_rotation(target_club uuid) returns void` — caller only; closes the gap in positions.
  - `remove_from_host_rotation(target_club uuid, target_profile uuid) returns void` — organizer only; closes the gap.
  - `move_in_host_rotation(target_club uuid, target_profile uuid, new_position int) returns void` — organizer only; positions stay 1..n contiguous.
  - All granted to `authenticated` only; revoked from `public, anon`.
  - Leaving the group (`club_members` delete or status change) removes the rotation row — trigger on `club_members`.
  - Validation: `place_name` trimmed 1–80; `address_line` ≤ 200; `locality` ≤ 80.

- [ ] **Step 1: Write the failing pgTAP test** `host_rotation.test.sql` with these assertions (fixture: one group, host Alice, members Carol, Dan; outsider Bob):
  - `has_column('public','clubs','hosts_rotate')`, `has_table('public','host_rotation')`, `has_column` for the three events columns.
  - `set_hosts_rotate` as Carol (member) throws `42501`; as Alice sets `hosts_rotate = true`.
  - Carol `join_host_rotation(club,'Carol''s place','1 Elm St','Suwanee')` → position 1 and a venue with that name/locality; Dan joins → position 2; Carol joining again throws `23505`; Bob joining throws `42501`.
  - Bob cannot `select` rows from `host_rotation`; Dan can see 2 rows.
  - `move_in_host_rotation(club, Dan, 1)` as Alice → Dan 1, Carol 2; as Carol throws `42501`.
  - `leave_host_rotation` as Dan → Carol is position 1.
  - Deleting Carol's `club_members` row removes her rotation row.
  - Direct `update public.events set host_id = …` as Alice (organizer) throws (guard).
- [ ] **Step 2: Run** `npm run test:db` — Expected: `host_rotation.test.sql` fails (missing column/table).
- [ ] **Step 3: Write both migrations** to the Interfaces above.
- [ ] **Step 4: Run** `npx supabase db reset --local && npm run test:db` — Expected: all files pass.
- [ ] **Step 5: Commit**
```bash
git add supabase/migrations/20261205090000_outbox_kind_host_turn.sql supabase/migrations/20261205100000_host_rotation.sql supabase/tests/database/fixtures/host_rotation.test.sql
git commit -m "feat(rhythm): host rotation schema and rotation RPCs"
```

### Task 2: Host-turn asks (engine)

**Files:**
- Create: `supabase/migrations/20261205110000_host_turn_asks.sql`, `supabase/tests/database/fixtures/host_turn_asks.test.sql`

**Interfaces:**
- Consumes: Task 1 schema.
- Produces (SQL):
  - `refresh_host_ask(target_club uuid) returns void` — internal (no grants). Algorithm:
    1. If `clubs.hosts_rotate` is false or the rotation is empty: clear `host_asked_id` on all the club's future games; return.
    2. `g` := the club's soonest game with `status = 'published'`, `starts_at > now()`, `host_id is null`. Clear `host_asked_id` on every other future game of the club.
    3. `last` := `host_id` of the club's game with the latest `starts_at` among games with `host_id is not null` (past or future). Start position := `last`'s position + 1 (wrap), or 1 if none / `last` no longer in rotation.
    4. Walk the rotation from the start position, wrapping once, skipping ids in `g.host_passed_ids`. First hit → `g.host_asked_id`; none → null.
    5. If `g.host_asked_id` changed to a non-null person, insert `notification_outbox(recipient_id, club_id, event_id, kind 'host_turn', payload {event_id, starts_at}, dedupe_key 'host_turn:'||g.id||':'||person)` `on conflict do nothing`.
  - Triggers calling `refresh_host_ask(club_id)`: AFTER INSERT on `events`; AFTER UPDATE OF `status, starts_at, host_id, host_passed_ids` on `events`; AFTER INSERT/UPDATE/DELETE on `host_rotation`; AFTER UPDATE OF `hosts_rotate` on `clubs`. (Statement-level or row-level with recursion safety: `refresh_host_ask` writes only `host_asked_id`, which is not in the trigger column list.)
  - `answer_host_turn(target_event uuid, accept boolean) returns void` — caller must equal `host_asked_id` (else `42501`); game not started (`23514`). Accept: `host_id := caller`, `host_asked_id := null`, `venue_id :=` caller's rotation venue, `details_changed_at := now()`, and if `series_id is not null` add `'venue_id'` to `overrides` (mirror `update_event` in `20261018100000_event_updated_tag.sql`, including the editor's `event_views` upsert). Pass: append caller to `host_passed_ids`.
  - `assign_host_ask(target_event uuid, target_profile uuid) returns void` — organizer only; target must be in the rotation; sets `host_asked_id` and inserts the `host_turn` outbox row.
  - Both granted to `authenticated` only.

- [ ] **Step 1: Write the failing pgTAP test** `host_turn_asks.test.sql` (fixture: group with `hosts_rotate` on, rotation Carol(1), Dan(2), Erin(3); a venue; organizer Alice). Named cases:
  - `first_game_asks_position_1`: insert a future game → `host_asked_id = Carol`; one `host_turn` outbox row for Carol.
  - `one_ask_across_materialized_series`: create a weekly series and call `materialize_one_series(series)` → among its future games exactly one has `host_asked_id` (the soonest) and Carol has exactly one `host_turn` row.
  - `accept_moves_game_and_asks_next_game`: Carol `answer_host_turn(g1, true)` → `g1.host_id = Carol`, `g1.venue_id` = Carol's venue, `'venue_id' = any(g1.overrides)`, `g1.details_changed_at` not null; the next game now asks Dan.
  - `pass_asks_next_person`: Dan passes on g2 → `g2.host_asked_id = Erin`, `Dan = any(g2.host_passed_ids)`.
  - `everyone_passes_leaves_no_ask`: Erin and Carol also pass on g2 → `g2.host_asked_id is null`.
  - `rotation_continues_from_accepted`: Erin accepts g2 (after `assign_host_ask(g2, Erin)` by Alice) → g3 asks Carol (after Erin), not Dan.
  - `ask_moves_when_asked_game_cancelled`: cancel the asked game (`status = 'cancelled'` via `cancel_event`) → its `host_asked_id` is null and the next game is asked.
  - `ask_moves_when_asked_member_leaves`: delete the asked member's `club_members` row → the ask moves to the next person.
  - `answer_by_someone_else_refused`: Dan answering Carol's ask throws `42501`.
  - `turning_off_clears_asks`: `set_hosts_rotate(club,false)` → no future game has `host_asked_id`.
  - `assign_requires_organizer`: Carol calling `assign_host_ask` throws `42501`.
- [ ] **Step 2: Run** `npm run test:db` — Expected: the new file fails.
- [ ] **Step 3: Write the migration** to the Interfaces above.
- [ ] **Step 4: Run** `npx supabase db reset --local && npm run test:db` — Expected: all pass.
- [ ] **Step 5: Commit**
```bash
git add supabase/migrations/20261205110000_host_turn_asks.sql supabase/tests/database/fixtures/host_turn_asks.test.sql
git commit -m "feat(rhythm): one host ask at a time, accept moves the game home"
```

### Task 3: `host_turn` alert (in-app, push, email)

**Files:**
- Modify: `lib/notifications.ts`, `lib/notifications.test.ts`
- Modify: `supabase/functions/deliver-notifications/types.ts`, `templates/bodies.ts`, `__tests__/render.test.ts`

**Interfaces:**
- Consumes: outbox rows `kind = 'host_turn'`, payload `{event_id, starts_at}`.
- Produces: alert text "Your turn to host <game title> on <Wed 8 Sept>. Can you have it at your place?" routing to the game screen (`/clubs/<club>/events/<event>`); email subject "Your turn to host: <game title>".

- [ ] **Step 1: Write failing tests** — `notifications.test.ts`: `host_turn` renders the alert text above and the game route; `render.test.ts`: `host_turn` email has the subject above and a link to the game. Follow the `booking_invite_withdrawn` cases for shape.
- [ ] **Step 2: Run** `npx vitest run lib/notifications.test.ts` and `npx vitest run supabase/functions/deliver-notifications` — Expected: FAIL.
- [ ] **Step 3: Add `'host_turn'`** to the kind unions and switch cases in the four files (date via `formatEventDate` from `lib/events.ts` on the app side; the function's existing date helper in `bodies.ts`).
- [ ] **Step 4: Run** both — Expected: PASS.
- [ ] **Step 5: Commit**
```bash
git add lib/notifications.ts lib/notifications.test.ts supabase/functions/deliver-notifications/types.ts supabase/functions/deliver-notifications/templates/bodies.ts supabase/functions/deliver-notifications/__tests__/render.test.ts
git commit -m "feat(rhythm): host_turn alert"
```

### Task 4: Rotation client and group UI

**Files:**
- Create: `lib/host-rotation.ts`, `lib/host-rotation.test.ts`
- Create: `components/hub/HostRotationSection.tsx` (+ `components/hub/__tests__/HostRotationSection.test.tsx`, matching where hub component tests live)
- Create: `components/hub/HomePlaceSheet.tsx` (+ test)
- Modify: `lib/clubs.ts` (`hosts_rotate?: boolean` on `Club`, add to `CLUB_COLUMNS`)
- Modify: `app/clubs/[id]/settings.tsx` (toggle "Hosts rotate", below the warm-up toggle, same `Toggle` pattern as `onTogglePuzzle`)
- Modify: `app/clubs/[id]/(hub)/members.tsx` (mount `HostRotationSection` above the member list when `club.hosts_rotate`)

**Interfaces:**
- Consumes: Task 1 RPCs.
- Produces (`lib/host-rotation.ts`), each returning `{ error: string | null }` (plus data where noted), never throwing, logging with `console.error` like `lib/bookings.ts`:
  - `type RotationEntry = { profileId: string; name: string; position: number; venueId: string; placeName: string; locality: string | null }`
  - `fetchHostRotation(clubId: string): Promise<RotationEntry[] | null>` — `host_rotation` joined to `profiles(name)` and `venues(name, locality)`, ordered by `position`.
  - `setHostsRotate(clubId: string, enabled: boolean)`
  - `joinHostRotation(clubId: string, place: { name: string; address: string; locality: string })`
  - `updateMyHomePlace(clubId: string, place: { name: string; address: string; locality: string })`
  - `leaveHostRotation(clubId: string)`
  - `removeFromHostRotation(clubId: string, profileId: string)`
  - `moveInHostRotation(clubId: string, profileId: string, newPosition: number)`
  - `defaultPlaceName(name: string | null): string` → `"<First>'s place"` (uses `firstName` from `lib/game-page.ts`), `"My place"` when no name.
- `HostRotationSection({ clubId, isOrganizer, myId })`: heading "Host rotation"; ordered rows "1. Carol · Suwanee"; for me: "Edit my place", "Leave the rotation"; for organizers: Move up / Move down / Remove per row (labels `Move <name> up`, `Move <name> down`, `Remove <name> from the rotation`); if I'm not in it: "Add me to the rotation" opens `HomePlaceSheet`.
- `HomePlaceSheet({ initial, onSave, onClose })`: fields "Name of your place" (default `defaultPlaceName`), "Street address", "Town"; helper "Only people in this group see your address."; buttons "Save my place" / "Never mind".

- [ ] **Step 1: Write failing tests**:
  - `host-rotation.test.ts`: each wrapper calls the RPC with exact arg names (`target_club`, `target_profile`, `new_position`, `place_name`, `address_line`, `locality`, `enabled`); an RPC error returns a readable `error`; `defaultPlaceName('Carol Smith') === "Carol's place"`, `defaultPlaceName(null) === 'My place'`.
  - `HostRotationSection.test.tsx`: lists entries in order; member not in rotation sees "Add me to the rotation"; organizer sees "Move Dan up" and pressing it calls `moveInHostRotation(club, Dan, 1)`; non-organizer sees no Move/Remove.
  - `HomePlaceSheet.test.tsx`: Save disabled with an empty name; Save calls `onSave` with trimmed values.
- [ ] **Step 2: Run** `npx vitest run lib/host-rotation.test.ts components/hub` — Expected: FAIL.
- [ ] **Step 3: Implement** the lib, the two components, and the settings/members wiring.
- [ ] **Step 4: Run** the same, plus `npx tsc --noEmit` and `npx vitest run lib/design-drift.test.ts` — Expected: PASS.
- [ ] **Step 5: Commit**
```bash
git add lib/host-rotation.ts lib/host-rotation.test.ts lib/clubs.ts components/hub/HostRotationSection.tsx components/hub/HomePlaceSheet.tsx components/hub/__tests__/HostRotationSection.test.tsx components/hub/__tests__/HomePlaceSheet.test.tsx "app/clubs/[id]/settings.tsx" "app/clubs/[id]/(hub)/members.tsx"
git commit -m "feat(rhythm): host rotation settings and Members section"
```
(Adjust test paths to where the existing hub component tests actually live.)

### Task 5: Host turn on the game screen

**Files:**
- Create: `components/game/HostTurnCard.tsx` (+ test next to other `components/game` tests)
- Modify: `lib/events.ts` (`host_asked_id: string | null`, `host_id: string | null` on the game type + select list)
- Modify: `lib/host-rotation.ts` (`answerHostTurn(eventId: string, accept: boolean)`, `assignHostAsk(eventId: string, profileId: string)`)
- Modify: `app/clubs/[id]/events/[eventId]/index.tsx`, `app/__tests__/events-detail.test.tsx`

**Interfaces:**
- Consumes: Task 2 RPCs; Task 4 `fetchHostRotation`.
- `HostTurnCard({ askedName, isMe, isOrganizer, rotation, onAnswer, onAssign, busy })`:
  - `isMe`: "Your turn to host. Have it at your place?" + buttons "Host at my place" (secondary) / "Pass this time" (ghost).
  - Others, asked person exists: "Whose house is next? <First>'s turn." (no buttons).
  - Nobody asked and `isOrganizer`: "Nobody's hosting yet" + "Ask someone" opening a list of rotation names (each calls `onAssign(profileId)`).
  - Rendered only when `club.hosts_rotate`, the game is upcoming and not cancelled, and `host_id` is null. Placed directly under the facts card.
- Facts card: when `host_id` is set, the place row's secondary line reads "<First>'s hosting" (the town moves after it: "Carol's hosting · Suwanee").

- [ ] **Step 1: Write failing tests**:
  - `HostTurnCard.test.tsx`: the three states above with exact copy; "Host at my place" calls `onAnswer(true)`; "Pass this time" calls `onAnswer(false)`.
  - `events-detail.test.tsx`: with `hosts_rotate` and `host_asked_id = me` the card shows "Host at my place"; with `host_id` set the facts card shows "Carol's hosting · Suwanee" and no card.
- [ ] **Step 2: Run** `npx vitest run components/game app/__tests__/events-detail.test.tsx` — Expected: FAIL.
- [ ] **Step 3: Implement** and wire; after an answer, reload the game.
- [ ] **Step 4: Run** the same + `npx tsc --noEmit` — Expected: PASS.
- [ ] **Step 5: Commit**
```bash
git add components/game/HostTurnCard.tsx components/game/__tests__/HostTurnCard.test.tsx lib/events.ts lib/host-rotation.ts "app/clubs/[id]/events/[eventId]/index.tsx" app/__tests__/events-detail.test.tsx
git commit -m "feat(rhythm): host turn card on the game screen"
```

### Task 6: Standing seats (database)

**Files:**
- Create: `supabase/migrations/20261205120000_standing_seats.sql`, `supabase/tests/database/fixtures/standing_seats.test.sql`

**Interfaces:**
- Produces (SQL):
  - `standing_seats(series_id uuid references event_series on delete cascade, profile_id uuid references profiles on delete cascade, claimed_at timestamptz not null default now())`, PK `(series_id, profile_id)`. RLS select for members of the series' club; no write policies.
  - `bookings.source text not null default 'manual' check (source in ('manual','standing'))`.
  - `standing_seat_limit(target_series uuid) returns int` — `assigned_tables`: `table_count * 4`; `open_seating`: `capacity` (null → null = unlimited).
  - `book_standing_seat(target_event uuid, holder uuid) returns void` — internal, no grants. Skips if the game is not published, has started, is `invite_only`, or the holder has any non-cancelled booking for it. Otherwise follows `commit_booking`'s single-player path (lock event row, `plan_seating(target_event, array[holder], null, true)`, insert `booking_groups` + `bookings` with `booked_by = holder`, `source = 'standing'`; waitlisted when not seated, then `promote_waitlist`). Does not use `auth.uid()`.
  - `claim_standing_seat(target_series uuid) returns jsonb {booked int, waitlisted int}` — caller is a member; series not ended (`ended_at is null`) and not `invite_only` (`23514`, message `invite_only`); locks the series row; `count < standing_seat_limit` (`23514`, message `standing seats full`); already holding → returns `{0,0}`. Inserts the row, then `book_standing_seat` for each future published occurrence in `starts_at` order.
  - `release_standing_seat(target_series uuid, target_profile uuid default null) returns jsonb {cancelled int}` — `null` = caller; someone else requires organizer. Deletes the row, then calls `cancel_booking(b.id)` for each of that person's future `source = 'standing'`, non-cancelled bookings in the series.
  - AFTER INSERT trigger on `events` (`series_id is not null`): `book_standing_seat(new.id, holder)` for each holder ordered by `claimed_at`.
  - AFTER UPDATE OF `ended_at` on `event_series` (set non-null): delete its `standing_seats`.
  - Grants: `claim_standing_seat`, `release_standing_seat`, `standing_seat_limit` to `authenticated`.

- [ ] **Step 1: Write the failing pgTAP test** `standing_seats.test.sql` (fixture: group, organizer Alice, members Carol, Dan, Erin, Fred, Gina; a weekly `assigned_tables` series with `table_count = 1`, materialized). Named cases:
  - `limit_is_four_per_table` / `limit_open_seating_uses_capacity` / `limit_open_seating_null_is_unlimited`.
  - `claim_books_or_waitlists_each_future_game`: fill one future game by hand with 4 bookings, then Carol claims → booked in every other future game, waitlisted in the full one; result `{booked: n-1, waitlisted: 1}`; no game over capacity.
  - `claim_twice_is_noop`.
  - `fifth_claim_refused` → `23514`.
  - `invite_only_series_refused` → `23514`.
  - `new_occurrence_books_holders_in_claim_order`: extend the horizon (`materialize_one_series(series, 70)`) → the new game has holders' bookings with `source = 'standing'`.
  - `missing_one_game_keeps_standing_seat`: Carol `cancel_booking` on one game → her `standing_seats` row remains; other games' bookings remain.
  - `release_cancels_only_standing_bookings`: Carol has one `manual` booking in a game outside the series and the series' standing bookings → release cancels only the series' future standing ones; waitlisted Dan is promoted.
  - `organizer_releases_anyone` / `member_cannot_release_others` (`42501`).
  - `ending_series_clears_standing_seats`.
- [ ] **Step 2: Run** `npm run test:db` — Expected: FAIL.
- [ ] **Step 3: Write the migration.**
- [ ] **Step 4: Run** `npx supabase db reset --local && npm run test:db` — Expected: all pass (including existing bookings/series files).
- [ ] **Step 5: Commit**
```bash
git add supabase/migrations/20261205120000_standing_seats.sql supabase/tests/database/fixtures/standing_seats.test.sql
git commit -m "feat(rhythm): standing seats on repeating games"
```

### Task 7: Standing seats on the game screen

**Files:**
- Create: `lib/standing-seats.ts` (+ test), `components/game/StandingSeatRow.tsx` (+ test)
- Modify: `app/clubs/[id]/events/[eventId]/index.tsx`, `app/__tests__/events-detail.test.tsx`

**Interfaces:**
- Consumes: Task 6 RPCs; the game's `series_id`, series `frequency`, `game_mode`.
- Produces (`lib/standing-seats.ts`):
  - `type StandingSeats = { holders: { profileId: string; name: string }[]; limit: number | null }`
  - `fetchStandingSeats(seriesId: string): Promise<StandingSeats | null>`
  - `claimStandingSeat(seriesId: string): Promise<{ error: string | null; booked: number; waitlisted: number }>` — maps `standing seats full` → "Standing seats are full.", `invite_only` → "This game is invite-only, so seats can't be held."
  - `releaseStandingSeat(seriesId: string, profileId?: string): Promise<{ error: string | null }>`
  - `standingSeatLabel(frequency: 'weekly' | 'biweekly' | 'monthly_nth_weekday'): string` (exact copy in Global Constraints).
- `StandingSeatRow({ label, holders, limit, mine, isOrganizer, onClaim, onRelease, busy })` on a surface card under the seats section, shown only for series games that aren't invite-only or cancelled:
  - Not mine, room left: the label as a secondary button; muted line "<n> of <limit> standing seats held" (or "<n> standing seats held" when unlimited).
  - Not mine, full: "Standing seats are full".
  - Mine: "You have a standing seat" + ghost "Give up my standing seat", which asks once: "Give up your standing seat? You'll be taken out of the games it booked you into." with "Give it up" / "Keep it".
  - Organizer: holder names with "Release <name>'s standing seat" per holder.
  - After a claim with waitlisted > 0: note "You're on the waitlist for <n> game(s) that were already full."

- [ ] **Step 1: Write failing tests**:
  - `standing-seats.test.ts`: RPC arg names (`target_series`, `target_profile`); error mapping above; `standingSeatLabel` for all three frequencies.
  - `StandingSeatRow.test.tsx`: the four states with exact copy; confirm flow calls `onRelease()` only after "Give it up".
  - `events-detail.test.tsx`: a series game shows "Hold my seat every week"; a non-series game shows no row; an invite-only series game shows no row.
- [ ] **Step 2: Run** `npx vitest run lib/standing-seats.test.ts components/game app/__tests__/events-detail.test.tsx` — Expected: FAIL.
- [ ] **Step 3: Implement** and wire (reload seating after claim/release).
- [ ] **Step 4: Run** the same + `npx tsc --noEmit` + `npx vitest run lib/design-drift.test.ts` — Expected: PASS.
- [ ] **Step 5: Commit**
```bash
git add lib/standing-seats.ts lib/standing-seats.test.ts components/game/StandingSeatRow.tsx components/game/__tests__/StandingSeatRow.test.tsx "app/clubs/[id]/events/[eventId]/index.tsx" app/__tests__/events-detail.test.tsx
git commit -m "feat(rhythm): hold my seat on repeating games"
```

### Task 8: Visual baselines, full checks, QA Pass, dev, PR

**Files:**
- Modify: `e2e/visual.spec.ts` (+ new snapshots)

- [ ] **Step 1: Add visual tests** (fixture data via `fixtureAdminClient`, reset afterwards as the existing tests do): "group members with a host rotation" (Members tab, organizer view), "event detail with a host turn" (asked member's view), "event detail with standing seats" (series game, member with a standing seat). Mask anything run-dependent (same global mask list).
- [ ] **Step 2: Run** with local Supabase env exported (`npx supabase status -o env` → `SUPABASE_LOCAL_URL`/`ANON_KEY`/`SERVICE_ROLE_KEY`): `npx playwright test -g "host rotation|host turn|standing seats" --update-snapshots`, look at each new PNG, then `npm run test:visual` — Expected: all pass.
- [ ] **Step 3: Full checks** — `npx tsc --noEmit`, `npx vitest run`, `npm run test:db`, `npm run test:visual` all pass; then `npx supabase db reset --local`.
- [ ] **Step 4: QA Pass artifact** — per `CLAUDE.md`: read the live artifact, add steps for (a) turning on Hosts rotate and joining with a place, (b) accepting and passing a host turn, (c) claiming, using and giving up a standing seat; new `data-id`s only; update the scenario fractions and footer total.
- [ ] **Step 5: Push migrations and the function to dev** — `npx supabase db push --project-ref rzutuhabxzcateutaojo --yes`; `npx supabase functions deploy deliver-notifications --project-ref rzutuhabxzcateutaojo --yes`.
- [ ] **Step 6: Commit, push, open the PR** to `main` titled "Pivot batch 4b-1: rotating host and standing seats", body listing the prod deploy needs (migrations `20261205090000`–`20261205120000`, `deliver-notifications`).
