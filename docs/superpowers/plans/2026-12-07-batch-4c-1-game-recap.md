# Batch 4c-1: Group-game recap + milestones — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The morning after each regular group game, the people who played get an in-app alert and a recap card on the game's screen (milestones, winners, one photo, next game and its date poll), with a shareable story image; hosts can turn recaps off per group.

**Architecture:** One members-only definer RPC, `game_recap(target_event)`, returns everything the card shows, with milestones computed in an internal SQL helper. A 15-minute pg_cron job queues one `game_recap` outbox row per player, inserted already marked sent so it is in-app only. The share image reuses the night-recap pipeline: the `night-recap` edge function gets a game branch backed by a service-role `game_recap_image` RPC and an event-scoped recap key, and a new Vercel route draws it with helpers extracted from the night image route.

**Tech Stack:** Expo Router + React Native Web, Supabase (Postgres 15, pgTAP, pg_cron), Deno edge functions, `@vercel/og`, vitest, Playwright visual tests.

**Spec:** `docs/superpowers/specs/2026-12-07-batch-4c-recaps-design.md` (the "4c-1 design" section). Read it first; this plan does not repeat its reasoning.

## Global Constraints

- Branch `feat/pivot-batch-4c1-game-recap`, cut from `main` (91822c9). PR targets `main`.
- Stage files by explicit path only. Never commit `CLAUDE.md`, `docs/product-brief.md` or `social media assets/`.
- Linen & Jade: `docs/design/RULES.md`; `lib/design-drift.test.ts` must pass and its baseline may only shrink. Nothing under 16px. One terracotta filled element per screen. `type.heading` never bold. The in-app recap card is NOT themed (themes style only the event page, OG image, group header, email header — and the share image, which is drawn like the night recap image).
- No prettier — hand-format to match surrounding code.
- RLS stays as strict as today. Nothing new granted to `anon`. Internal helpers: execute revoked from `public, anon, authenticated`. Image-path RPCs: granted to `service_role` only.
- A recap exists only for: `events.event_type = 'regular'`, `events.status = 'published'`, club `kind = 'group'`, `clubs.recaps_enabled`, at least one `confirmed` booking, and `now() >= public.night_morning_after(e.ends_at, c.timezone)`.
- Who may see a recap: an active member with a `confirmed` booking on the game, or an organizer of the group (`is_club_organizer`).
- No leaderboard, rank, points, streak or "ahead" language anywhere. Win counts per person only. No pronouns in generated copy.
- Never the words "NMJL" or "official".
- Migration timestamps in this PR: `20261207090000`–`20261207130000`.
- Commands: unit `npx vitest run <path>`; DB `npm run test:db` (then `npx supabase db reset --local`); types `npx tsc --noEmit`; visual `npm run test:visual`.
- Exact copy (spec + this plan):
  - Milestones: "The group's 10th game!" / "The group's 25th game!" / "The group's 50th game!"; "One year of games together!"; "First win for <Name>!"; "First win for <Name>, who joined as a new player!"; "First game with the group: <names>. Welcome!" (names: "A", "A and B", "A, B and C", more than 3 → "A, B, C and N more").
  - Alert: headline "Your game recap", detail "<Group>: who won and what's next."
  - Card: heading "Game recap"; section labels "Who won", "Next game"; win line "<Name> · 1 win" / "<Name> · N wins"; next game line "<date> · <Name>'s hosting" or "<date> · No host yet"; button "Share recap".
  - Setting: label "Game recaps"; help "The morning after each game, players see who won and what's next."

## Review Focus

1. **A game with no rounds recorded and no photos** — the card still appears with the next game; the "Who won" section and photo are simply absent, never an empty heading. (Task 2 test `recap_without_rounds_has_empty_winners`; Task 5 test `hides_winners_section_when_none`.)
2. **A member who was waitlisted, invited, or cancelled** — no alert and `game_recap` returns null for them, unless they organize the group. (Task 2 test `waitlisted_member_gets_null`; Task 3 test `only_confirmed_players_get_alerts`.)
3. **Deploying onto a group with months of past games** — no alert flood: only games whose morning-after was within the last 2 days are queued, and running the job twice queues nothing new. (Task 3 tests `old_games_not_backfilled`, `queue_is_idempotent`.)
4. **Mahj Nights, cancelled games, and groups with recaps off** — none get a game recap or an alert (a converted night keeps its own night recap). (Task 2 test `mahj_night_and_cancelled_get_null`; Task 3 test `recaps_off_queues_nothing`.)
5. **The next game is cancelled, or there is none** — the "Next game" section shows the next published, not-cancelled game after this one, or is absent. (Task 2 test `next_game_skips_cancelled`.)

---

## File Structure

**Migrations**
- `20261207090000_outbox_kind_game_recap.sql` — `alter type public.outbox_kind add value if not exists 'game_recap';` (own file).
- `20261207100000_club_recaps_setting.sql` — `clubs.recaps_enabled`, `set_club_recaps_enabled`.
- `20261207110000_game_recap.sql` — `game_recap_due_at`, `game_recap_allowed`, `game_milestones`, `game_recap`.
- `20261207120000_game_recap_alerts.sql` — `queue_game_recaps` + cron `queue-game-recaps`.
- `20261207130000_game_recap_image.sql` — `recap_keys.event_id`, `issue_game_recap_key`, `game_recap_image`.

**DB tests:** `supabase/tests/database/game_recap.test.sql`, `game_recap_alerts.test.sql`, `game_recap_image.test.sql`, plus the setting tests in `game_recap.test.sql`.

**Edge / API:** `supabase/functions/night-recap/{index,logic}.ts` (+ `__tests__`), `api/_recap.ts`, new `api/_recap-tree.ts` (helpers extracted from `api/recap/[token].ts`), new `api/recap/game/[eventId].ts`.

**Notifications:** `lib/notifications.ts`, `supabase/functions/deliver-notifications/types.ts`, `.../templates/bodies.ts`.

**App:** `lib/clubs.ts` (Club type + `CLUB_COLUMNS`), new `lib/game-recap.ts` (+ test), `lib/recap.ts`, new `components/game/GameRecapCard.tsx` (+ test), `app/clubs/[id]/events/[eventId]/index.tsx`, `app/clubs/[id]/settings.tsx`.

---

### Task 1: Recap setting and outbox kind

**Files:**
- Create: `supabase/migrations/20261207090000_outbox_kind_game_recap.sql`, `supabase/migrations/20261207100000_club_recaps_setting.sql`
- Modify: `lib/clubs.ts` (`Club` type, `CLUB_COLUMNS`, new setter), `app/clubs/[id]/settings.tsx` (toggle after the warm-up puzzle toggle, same `gameModeRow` shape as `onTogglePuzzle`)
- Test: `supabase/tests/database/game_recap.test.sql` (setting section), `lib/clubs.test.ts`

**Interfaces:**
- Produces: column `clubs.recaps_enabled boolean not null default true`; RPC `set_club_recaps_enabled(target_club uuid, enabled boolean) returns void` (definer, `assert_club_organizer`, `coalesce(enabled, true)`, granted to `authenticated`); `Club.recaps_enabled?: boolean`; `setRecapsEnabled(clubId: string, enabled: boolean): Promise<{ error: string | null }>` in `lib/clubs.ts`; enum value `outbox_kind 'game_recap'`.

- [ ] **Step 1: Write failing pgTAP tests** — `recaps_enabled_defaults_true`; `organizer_can_turn_recaps_off`; `member_cannot_set_recaps` (throws the same error `set_club_puzzle_enabled` throws for a member); `anon_cannot_execute_set_club_recaps_enabled`.
- [ ] **Step 2: Run** `npm run test:db` — Expected: those fail.
- [ ] **Step 3: Write both migrations**, modelled on `20261201090000_weekly_puzzle.sql`'s setting and `20261206090000_outbox_kind_event_date_moved.sql`.
- [ ] **Step 4: Unit test** `setRecapsEnabled calls set_club_recaps_enabled with target_club and enabled` in `lib/clubs.test.ts` (mock pattern as the existing setter tests), then implement.
- [ ] **Step 5: Settings toggle** — label and help copy from Global Constraints; `accessibilityLabel="Game recaps"`; handler mirrors `onTogglePuzzle` (RPC then `patchClub`). Organizer-only like the puzzle toggle.
- [ ] **Step 6: Run** `npm run test:db`, `npx vitest run lib/clubs.test.ts`, `npx tsc --noEmit` — Expected: PASS.
- [ ] **Step 7: Commit** `feat(recap): group setting for game recaps and the game_recap alert kind`.

### Task 2: `game_recap` and milestones (SQL)

**Files:**
- Create: `supabase/migrations/20261207110000_game_recap.sql`
- Test: `supabase/tests/database/game_recap.test.sql`

**Interfaces:**
- Consumes: `night_morning_after(ends timestamptz, tz text)`, `first_name(text)`, `is_club_organizer(uuid)`, `clubs.recaps_enabled`.
- Produces (all `security definer`, `set search_path = public`):
  - `game_recap_due_at(target_event uuid) returns timestamptz` — internal. Null unless the game passes every eligibility rule in Global Constraints except the time check; else `night_morning_after(e.ends_at, c.timezone)`.
  - `game_recap_allowed(target_event uuid, viewer uuid) returns boolean` — internal. Active member with a confirmed booking on the game, or organizer of its club.
  - `game_milestones(target_event uuid) returns text[]` — internal. Lines in this order: game count, one year, first wins (one line each, at most 3, in win-count order), newcomers (one line).
  - `game_recap(target_event uuid) returns jsonb` — granted to `authenticated`. Null unless due_at is non-null, `now() >= due_at`, and `game_recap_allowed(target_event, auth.uid())`. Shape:
    ```json
    { "event_id": "uuid", "club_id": "uuid", "timezone": "America/New_York",
      "milestones": ["The group's 10th game!"],
      "winners": [{ "name": "Priya", "wins": 3 }],
      "photo": { "bucket": "message-images", "path": "…" } | null,
      "next_game": { "id": "uuid", "starts_at": "…", "host_name": "Bea" | null } | null }
    ```

Rules the tests pin (spec "Milestones" and "The card"):
- **Game count:** club's events with `status = 'published'` (any `event_type`) and `ends_at <= target.ends_at`; line only when the count is exactly 10, 25 or 50.
- **One year:** first game = earliest such event's `starts_at`; line when `target.starts_at >= first + interval '1 year'` and no earlier published game of the club also satisfies that.
- **First win:** a `table_rounds.winner_profile_id` on this game with no `table_rounds` win in the same club on an event whose `starts_at` is earlier. "New player" variant when `profiles.skill_level = 'beginner'` or the person has an `event_rsvps` row with `is_beginner` on a `mahj_night` event of this club (match on `event_rsvps` linked user).
- **Newcomers:** confirmed bookings on this game whose person has no confirmed booking on an earlier published event of the club, and whose `club_members.joined_at` is after the first game's `starts_at`.
- **Winners:** top 3 by win count, then name; `first_name(display_name)`; no points in the output.
- **Photo:** newest `message_attachments` in a `message_threads` row with `event_id = target`; else newest `club_media` `kind = 'photo'` with `created_at` between `starts_at` and `due_at`; else null.
- **Next game:** the club's earliest event with `status = 'published'` and `starts_at > target.starts_at`; `host_name` = first name of `events.host_id`, else null.

- [ ] **Step 1: Write failing pgTAP tests** (use the fixtures under `supabase/tests/database/fixtures` as the 4b tests do; set `now` by creating games relative to `now()`):
  - `recap_null_before_morning_after`, `recap_shown_after_morning_after`
  - `waitlisted_member_gets_null`, `organizer_without_booking_sees_recap`, `non_member_gets_null`
  - `mahj_night_and_cancelled_get_null`, `recaps_off_gets_null`
  - `recap_without_rounds_has_empty_winners` (`winners = '[]'`, `photo` null)
  - `winners_top_three_by_wins_without_points` (4 winners recorded → 3 returned, no `points` key)
  - `tenth_game_milestone` (`milestones @> array['The group''s 10th game!']`), `ninth_game_has_no_count_milestone`
  - `one_year_milestone_only_on_first_game_past_a_year`
  - `first_win_line`, `first_win_new_player_line` (skill_level beginner), `second_win_has_no_line`
  - `newcomer_line_lists_three_and_more` (5 newcomers → `'First game with the group: A, B, C and 2 more. Welcome!'`), `founding_members_are_not_newcomers`
  - `photo_prefers_game_thread_image`, `photo_falls_back_to_group_photo_in_window`
  - `next_game_skips_cancelled`, `next_game_host_name`
  - `anon_cannot_execute_game_recap`, `internal_helpers_not_executable_by_authenticated`
- [ ] **Step 2: Run** `npm run test:db` — Expected: FAIL (functions missing).
- [ ] **Step 3: Write the migration.**
- [ ] **Step 4: Run** `npm run test:db` — Expected: PASS. Then `npx supabase db reset --local`.
- [ ] **Step 5: Commit** `feat(recap): game_recap with milestones for regular group games`.

### Task 3: Morning-after alerts

**Files:**
- Create: `supabase/migrations/20261207120000_game_recap_alerts.sql`
- Modify: `lib/notifications.ts` (`OutboxKind` union, `describeNotification` case), `supabase/functions/deliver-notifications/types.ts`, `supabase/functions/deliver-notifications/templates/bodies.ts`
- Test: `supabase/tests/database/game_recap_alerts.test.sql`, `lib/notifications.test.ts`, `supabase/functions/deliver-notifications/__tests__/render.test.ts` (iterates kinds already)

**Interfaces:**
- Consumes: `game_recap_due_at(uuid)`.
- Produces: `queue_game_recaps() returns integer` (rows inserted; definer; execute revoked from `public, anon, authenticated`); cron job `queue-game-recaps` at `*/15 * * * *` running `select public.queue_game_recaps()` (guarded `cron.unschedule` first, as in `queue_event_reminders`).

Behavior: for each event with non-null `game_recap_due_at` and `now() >= due_at and now() < due_at + interval '2 days'`, insert one `notification_outbox` row per confirmed booking's `profile_id`: `kind 'game_recap'`, `club_id`, `event_id`, `payload '{}'`, `dedupe_key 'game_recap:' || event_id || ':' || profile_id`, **`sent_at = now()`** (in-app only: `claim_notification_batch` only claims `sent_at is null`), `on conflict (dedupe_key) do nothing`.

- [ ] **Step 1: Write failing pgTAP tests** — `only_confirmed_players_get_alerts`; `old_games_not_backfilled` (due 3 days ago → 0 rows); `queue_is_idempotent` (second run returns 0); `recaps_off_queues_nothing`; `rows_are_never_claimed_for_email` (`claim_notification_batch` returns none of them); `alert_appears_in_fetch_my_notifications` for the player; `cron_job_scheduled`.
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Write the migration.**
- [ ] **Step 4: Unit test** in `lib/notifications.test.ts`: `describeNotification game_recap` → `{ headline: 'Your game recap', detail: '<club_name>: who won and what\'s next.', href: '/clubs/<club>/events/<event>' }`. Add the `case` (the `never` default forces it). Add the kind to deliver-notifications `types.ts` and a `bodies.ts` template (subject "Your game recap", body "<Group>: who won and what's next.", CTA to the game) so render tests stay exhaustive, though these rows are never emailed.
- [ ] **Step 5: Run** `npm run test:db`, `npx vitest run lib/notifications.test.ts supabase/functions/deliver-notifications`, `npx tsc --noEmit` — PASS; reset local DB.
- [ ] **Step 6: Commit** `feat(recap): in-app alert the morning after each group game`.

### Task 4: Shareable recap image

**Files:**
- Create: `supabase/migrations/20261207130000_game_recap_image.sql`, `api/_recap-tree.ts`, `api/recap/game/[eventId].ts`
- Modify: `supabase/functions/night-recap/index.ts`, `supabase/functions/night-recap/logic.ts`, `api/recap/[token].ts` (import the extracted helpers; output unchanged), `api/_recap.ts`, `lib/recap.ts`
- Test: `supabase/tests/database/game_recap_image.test.sql`, `supabase/functions/night-recap/__tests__/logic.test.ts`, `lib/recap.test.ts`, existing `api` tests if any cover `[token].ts`

**Interfaces:**
- Consumes: `game_recap_due_at`, `game_recap_allowed`, `game_milestones`.
- Produces:
  - `recap_keys.event_id uuid null references events on delete cascade`.
  - `issue_game_recap_key(target_event uuid, viewer uuid) returns text` — service_role only; null unless due and allowed; key lives 1 hour, row carries `club_id` and `event_id`.
  - `game_recap_image(target_event uuid, viewer uuid, recap_key text) returns jsonb` — service_role only; allowed when `game_recap_allowed(target_event, viewer)` or a live key whose `event_id = target_event`; null unless due. Shape: `{ group_name, starts_at, timezone, theme_id, milestones: text[], winners: [{name, wins}], photos: [{bucket, path}] (0–1), next_game: { starts_at, host_name } | null }`.
  - A club-scoped (night) key, whose `event_id` is null, must NOT open a game image.
  - `night-recap` GET `?event=<uuid>&k=<key>` → `game_recap_image`; POST `{ action: 'game_key', event }` → `{ key }` or 403. Existing `token` paths unchanged. In `logic.ts`: `parseGameRecapQuery(params): { event: string; key: string | null } | null` (uuid check), `parseGameKeyRequest(body): string | null`, `shapeGameRecap(raw, photoUrls): GameRecap`.
  - `api/_recap.ts`: `type GameRecap` and `fetchGameRecap(eventId: string, cred: { key?: string | null; jwt?: string | null }): Promise<GameRecap | null>`.
  - `api/recap/game/[eventId].ts`: 1080×1920, `Cache-Control: private, no-store`, `X-Robots-Tag: noindex`, 404 when null. Blocks: theme art (`loadWideArt(nightTheme(theme_id), origin)`), group name, date (`previewWhen`), milestone lines, one photo, winners ("<Name> · N wins"), "Next: <date> at <Name>'s" or "Next: <date>", "MahjHero" footer.
  - `lib/recap.ts`: `gameRecapImageUrl(eventId: string, key: string): string` (`${appOrigin()}/api/recap/game/<eventId>?k=<key>`), `fetchGameRecapKey(eventId: string): Promise<string | null>`, and `shareRecap(url, title?, fileName = 'mahj-night-recap.png')` — game uses `'game-recap.png'`.

- [ ] **Step 1: Failing pgTAP tests** — `game_key_issued_only_when_due_and_allowed`; `game_image_opens_with_event_key`; `night_key_does_not_open_game_image`; `key_for_other_game_rejected`; `game_image_functions_not_granted_to_authenticated`.
- [ ] **Step 2: Failing unit tests** — night-recap logic: `parseGameRecapQuery rejects non-uuid`, `parseGameKeyRequest requires action game_key`, `shapeGameRecap keeps one photo and three winners`; `lib/recap.test.ts`: `gameRecapImageUrl builds /api/recap/game/<id>?k=`.
- [ ] **Step 3: Run** both suites — Expected: FAIL.
- [ ] **Step 4: Implement** migration, edge branch, helper extraction (night image byte-for-byte unchanged in layout), game route, client helpers.
- [ ] **Step 5: Run** `npm run test:db`, `npx vitest run supabase/functions/night-recap lib/recap.test.ts`, `npx tsc --noEmit` — PASS; reset local DB.
- [ ] **Step 6: Local smoke** — with `npx supabase functions serve night-recap` against local, render one game image as a confirmed player and get 404 for a non-player; note the result in the report.
- [ ] **Step 7: Commit** `feat(recap): shareable story image for a group game recap`.

### Task 5: The recap card on the game screen

**Files:**
- Create: `lib/game-recap.ts`, `lib/game-recap.test.ts`, `components/game/GameRecapCard.tsx`, `components/game/GameRecapCard.test.tsx`
- Modify: `app/clubs/[id]/events/[eventId]/index.tsx`

**Interfaces:**
- Consumes: RPC `game_recap`; `fetchDatePoll`, `voteEventDates` from `lib/date-poll.ts`; `DatePollCard`; `fetchGameRecapKey`, `gameRecapImageUrl`, `shareRecap` from `lib/recap.ts`.
- Produces: `type GameRecap = { eventId: string; clubId: string; timezone: string; milestones: string[]; winners: { name: string; wins: number }[]; photo: { bucket: 'message-images' | 'club-media'; path: string } | null; nextGame: { id: string; startsAt: string; hostName: string | null } | null }`; `fetchGameRecap(eventId: string): Promise<GameRecap | null | 'error'>`; `winLine(name: string, wins: number): string`; `nextGameLine(startsAt: string, timezone: string, hostName: string | null): string`.

Card behavior:
- Loaded in the game screen's `load()` only when `event.event_type !== 'mahj_night'`, `event.status !== 'cancelled'`, and `new Date(event.ends_at) <= now`. Rendered right after `GameFacts`. Null or `'error'` → nothing rendered (no error banner for a missing recap).
- Order: heading "Game recap"; milestone lines; "Who won" + win lines (section omitted when empty); one photo (signed with the same storage helper the app already uses for that bucket — find it in `lib/messages.ts` / club media code; never a public URL); "Next game" + `nextGameLine` (omitted when null); when the next game has an open poll (`fetchDatePoll(nextGame.id)` returns a poll), `DatePollCard` in `mode="voter"` directly under it, saving through `voteEventDates`; "Share recap" as a secondary (not terracotta-filled) button that fetches a key, then `shareRecap(gameRecapImageUrl(id, key), 'Game recap', 'game-recap.png')`; the button hides if no key comes back.
- The settings toggle (Task 1) off → `game_recap` returns null → no card.

- [ ] **Step 1: Failing tests** — `lib/game-recap.test.ts`: `maps rpc json to GameRecap`, `returns null for null rpc`, `returns 'error' on rpc error`, `winLine singular and plural` (`'Priya · 1 win'`, `'Priya · 3 wins'`), `nextGameLine with and without host` (`'<date> · Bea\'s hosting'`, `'<date> · No host yet'`, date via `optionDateLabel`). `GameRecapCard.test.tsx`: `renders milestones winners and next game`, `hides_winners_section_when_none`, `shows poll under next game when open`, `share button hidden without key`.
- [ ] **Step 2: Run** `npx vitest run lib/game-recap.test.ts components/game/GameRecapCard.test.tsx` — FAIL.
- [ ] **Step 3: Implement** lib, component, screen wiring.
- [ ] **Step 4: Run** those tests, `npx vitest run lib/design-drift.test.ts`, `npx tsc --noEmit` — PASS.
- [ ] **Step 5: Commit** `feat(recap): game recap card with next game and its date poll`.

### Task 6: Visual tests, QA Pass, dev, PR (controller)

- [ ] **Step 1:** Add Playwright cases in `e2e/visual.spec.ts` for a finished group game with the recap (milestone + winners + next game with a poll), one with no rounds, and the settings screen with the new toggle; record baselines; check any re-recorded existing baselines by eye. Reset the local DB afterwards.
- [ ] **Step 2:** Full run: `npx tsc --noEmit`, `npm test`, `npm run test:db`, `npm run test:visual`.
- [ ] **Step 3:** QA Pass: read the live artifact, add a scenario for the game recap (alert, card, poll vote, share, setting off) with new data-ids, update the footer count and subtitle; republish with `edit_version`.
- [ ] **Step 4:** Push migrations `20261207090000`–`130000` to dev and deploy `night-recap` and `deliver-notifications` to dev.
- [ ] **Step 5:** Open the PR to `main` and bind it.
