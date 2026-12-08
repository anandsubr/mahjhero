# Batch 4c-2: Season recap — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** At each season boundary, and on April 1 for the year, every group that played gets a frozen recap: an alert and email to each active member, a card at the top of the group's Games tab for 14 days, and a shareable story image.

**Architecture:** A pg_cron job runs hourly. When a group's local 9am boundary has passed within the last 2 days, it writes one `season_recaps` snapshot row (stats as jsonb) and queues one `season_recap` outbox row per active member. deliver-notifications then emails them as it does any other kind. The card reads the latest snapshot through a members-only RPC. The share image adds a season branch to the 4c-1 pipeline (`night-recap` edge function + Vercel route), keyed by a recap key scoped to the snapshot.

**Tech Stack:** Expo Router + React Native Web, Supabase (Postgres 15, pgTAP, pg_cron), Deno edge functions, `@vercel/og`, vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-07-batch-4c-recaps-design.md`, section "4c-2 design (season recap)". 4c-1 (PR #105, merged) is the pattern for every layer.

## Global Constraints

- Branch `feat/pivot-batch-4c2-season-recap` from `main` (fd5fe58). The PR targets `main`. **Must be on prod before Dec 21, 2026, 9am in any group's timezone.**
- Stage by explicit path only. Never commit `CLAUDE.md`, `docs/product-brief.md` or `social media assets/`.
- Linen & Jade (`docs/design/RULES.md`):
  - `lib/design-drift.test.ts` passes, and its baseline only shrinks.
  - Nothing under 16px.
  - At most one terracotta-filled element per screen.
  - Card titles in Figtree 700 (`type.bodyBold`); game-card padding 16–18px.
  - The in-app card is not themed. The share image is.
- No prettier.
- Nothing new granted to anon.
  - Internal helpers: execute revoked from `public, anon, authenticated`.
  - Image RPCs: `service_role` only.
  - Readers: active members only.
- Never "NMJL" or "official". No ranks, points or streaks.
- No pronouns in generated copy.
- Migration timestamps: `20261208090000`–`20261208120000`. DB tests go in `supabase/tests/database/fixtures/`.
- Commands:
  - unit: `npx vitest run <path>`
  - DB: `npm run test:db`, then `npx supabase db reset --local`
  - types: `npx tsc --noEmit`
  - visual: `npm run test:visual`
- Exact copy:
  - Season labels: the season that ended, plus its end year. Dec 21 → `Fall <Y>`, Mar 20 → `Winter <Y>`, Jun 21 → `Spring <Y>`, Sep 22 → `Summer <Y>`. `<Y>` is the boundary's local year.
  - Year recap (April 1): label `Your year of mahj`, subline `Before the new card comes out`.
  - Stat lines:
    - `<N> games played` / `1 game played`
    - `<M> different winners` / `1 winner` (omitted when 0)
    - `<K> new members` / `1 new member` (omitted when 0)
    - `Most hosted: <A> (<n>)` / `Most hosted: <A> and <B> (<n> each)` (omitted when none)
  - Alert/email headline: `Your fall recap`, `Your winter recap`, `Your spring recap`, `Your summer recap`, or `Your year of mahj`.
  - Alert/email detail: `<Group>: <N> games, <M> different winners.`, with `1 game` and `1 different winner` singulars. With no winners: `<Group>: <N> games.`
  - Email CTA `See the recap`, linking to `/clubs/<id>/games`.
  - Card heading `<Label> recap` (e.g. `Fall 2026 recap`), or `Your year of mahj` with the subline. Button `Share recap`.
  - Setting: label `Recaps`, help `After each game and at the end of each season, members see a recap.`, `accessibilityLabel="Recaps"`.

## Review Focus

1. **Timezone edges.** A group in `Pacific/Kiritimati` (UTC+14) and one in `Pacific/Pago_Pago` (UTC−11) each get exactly one recap per boundary, at their own 9am, and the period edges are in local time. (Task 1 tests `boundary_in_far_east_and_far_west_zones`, `one_recap_per_boundary`.)
2. **Deploying, or the job missing runs.** A boundary more than 2 days old never back-fills, and running the job twice creates nothing new. (Task 1 tests `old_boundary_not_backfilled`, `job_is_idempotent`.)
3. **Quiet groups, Mahj Night groups, recaps off.** No snapshot, no alert, no email. (Task 1 tests `group_without_games_gets_nothing`, `event_kind_club_gets_nothing`, `recaps_off_gets_nothing`.)
4. **No rotating hosts and no rounds.** The most-hosted and winners lines are omitted, never "0" or empty. (Task 1 test `stats_omit_empty_lines`; Task 4 test `hides_empty_stat_lines`.)
5. **Key scoping.** A season key opens only its own season image. It never opens a night recap or a game image, and night and game keys never open a season image. (Task 3 tests `season_key_never_opens_night_or_game`, `night_and_game_keys_never_open_season`.)

---

## File Structure

- **Migrations:**
  - `20261208090000_outbox_kind_season_recap.sql`: the enum value, in its own file.
  - `20261208100000_season_recaps.sql`: the `season_recaps` table and helpers `season_boundary_due`, `season_recap_stats` and `create_season_recaps`, the cron job `create-season-recaps`, and the reader `season_recap_latest`.
  - `20261208110000_season_recap_image.sql`: `recap_keys.season_recap_id`, re-defined `night_recap` / `game_recap_image` key checks, `issue_season_recap_key` and `season_recap_image`.
  - `20261208120000_recaps_setting_copy.sql`: only if any SQL comment or setter needs it; otherwise omit. The setting copy is client-side.
- **Notifications:**
  - `lib/notifications.ts`
  - `supabase/functions/deliver-notifications/{types.ts,templates/bodies.ts}`, plus the URL helper if the email needs `/clubs/<id>/games`.
- **Image:**
  - `supabase/functions/night-recap/{index,logic}.ts`
  - `api/_recap.ts`
  - new `api/recap/season/[id].ts`
  - `lib/recap.ts`
- **App:**
  - new `lib/season-recap.ts` (+ test)
  - new `components/hub/SeasonRecapCard.tsx` (+ `components/hub/__tests__/` test)
  - `app/clubs/[id]/(hub)/games.tsx`
  - `app/clubs/[id]/settings.tsx`

---

### Task 1: Season snapshots, the job, and the reader (SQL)

**Files:** the first two migrations above; `supabase/tests/database/fixtures/season_recaps.test.sql`; `supabase/tests/database/portable/grants.test.sql`.

**Interfaces (produces):**
- **Enum value:** `outbox_kind 'season_recap'`.
- **Table `season_recaps`:**
  - Columns:
    - `id uuid pk default gen_random_uuid()`
    - `club_id uuid not null references clubs on delete cascade`
    - `kind text not null check (kind in ('season','year'))`
    - `label text not null`
    - `period_start timestamptz not null`
    - `period_end timestamptz not null`
    - `stats jsonb not null`
    - `created_at timestamptz not null default now()`
    - `unique (club_id, kind, period_end)`
  - RLS on, all privileges revoked from `public, anon, authenticated`.
- **`season_boundary_due(tz text, at timestamptz) returns table (kind text, label text, period_start timestamptz, period_end timestamptz)`.** Internal. Returns the boundary whose local 9am fell in `(at - 2 days, at]`, or no rows.
  - Season boundaries: Mar 20, Jun 21, Sep 22, Dec 21 at 09:00 local. `period_start` is the previous boundary's 09:00 local.
  - Year: Apr 1 09:00 local, with `period_start` 12 months earlier.
- **`season_recap_stats(target_club uuid, from_ts timestamptz, to_ts timestamptz) returns jsonb`.** Internal. Returns:
  ```json
  { "games": 12, "winners": 5, "new_members": 3,
    "most_hosted": { "names": ["Bea","Kiki"], "count": 3 } | null,
    "photos": [{ "bucket": "message-images"|"club-media", "path": "…" }] }
  ```
  - `games`: published events of the club with `ends_at` in `[from, to)`.
  - `winners`: distinct `table_rounds.winner_profile_id` on those games.
  - `new_members`: active `club_members` with `joined_at` in `[from, to)`.
  - `most_hosted`: the top `host_id` count on those games, ties up to 2 names (first names, ordered by name), or null if no game had a host.
  - `photos`: up to 4, newest first, from game-thread `message_attachments` of those games plus `club_media` photos created in `[from, to)`.
- **`create_season_recaps() returns integer`** (snapshots created). Internal.
  - For each `kind='group'` club with `recaps_enabled`, take each row of `season_boundary_due(c.timezone, now())`.
  - Skip if `stats->>'games' = '0'`.
  - Insert the snapshot `on conflict do nothing`. Only when the insert happened, insert one outbox row per active member:
    - `kind 'season_recap'`, `club_id`, `event_id null`
    - `payload jsonb_build_object('season_recap_id', id, 'kind', kind, 'label', label, 'games', …, 'winners', …)`
    - `dedupe_key 'season_recap:' || id || ':' || profile_id`
    - `sent_at` null, so it is emailed. Check that `outbox_expires_at`'s 24h default for event-less rows doesn't expire it before deliver-notifications (1-minute cadence) claims it. If it could, say so.
- **Cron:** `create-season-recaps` at `7 * * * *`, with a guarded unschedule first.
- **`season_recap_latest(target_club uuid) returns jsonb`.** Granted to authenticated. Returns null unless the caller is an active member and a snapshot for the club has `created_at > now() - interval '14 days'`. Returns the newest:
  ```json
  { "id": "…", "club_id": "…", "kind": "season"|"year", "label": "Fall 2026", "stats": { … } }
  ```

- [ ] **Step 1: Failing pgTAP tests.**
  - `boundary_due_dec21_is_fall_with_sep22_start`
  - `boundary_due_apr1_is_year_with_12_month_period`
  - `boundary_due_none_mid_season`
  - `boundary_in_far_east_and_far_west_zones`
  - `one_recap_per_boundary`
  - `old_boundary_not_backfilled`
  - `job_is_idempotent`
  - `group_without_games_gets_nothing`
  - `event_kind_club_gets_nothing`
  - `recaps_off_gets_nothing`
  - `stats_counts_games_winners_new_members`
  - `most_hosted_tie_two_names`
  - `stats_omit_empty_lines` (no hosts → `most_hosted` null; no rounds → `winners` 0)
  - `photos_at_most_four_newest`
  - `alert_rows_for_every_active_member_not_removed`
  - `rows_are_claimed_for_email` (`claim_notification_batch` returns them)
  - `latest_visible_to_member_for_14_days`
  - `latest_null_for_non_member_and_after_14_days`
  - `anon_cannot_execute_season_recap_latest`
  - `internal_helpers_not_executable_by_authenticated`

  Test `season_boundary_due` with an explicit `at` rather than mocking `now()`. Test the job by inserting snapshots against a fixed boundary through a test-only wrapper, or by asserting through `season_boundary_due` with `at` set. Pick whichever the fixtures allow, and say which.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Write the migrations.
- [ ] **Step 4:** Run `npm run test:db` → PASS, then reset the local DB.
- [ ] **Step 5:** Commit `feat(recap): season and year recap snapshots, job and reader`.

### Task 2: Alert, email and setting copy

**Files:** `lib/notifications.ts` (+ test); `supabase/functions/deliver-notifications/types.ts`, `templates/bodies.ts` and its URL helper (+ render test); `app/clubs/[id]/settings.tsx` (+ its test); the `club-settings` visual baselines are re-recorded in Task 5.

- `describeNotification` for `season_recap`:
  - Headline from `payload.kind`/`payload.label`, per Global Constraints.
  - Detail `<club_name>: <games> games, <winners> different winners.`, with singulars, and the winners clause dropped at 0.
  - `href` is `/clubs/<club_id>/games`.
- The email has the same headline and paragraph, CTA `See the recap` linking to the group's Games tab, and the footer note other group-level emails use.
- The settings toggle label becomes `Recaps`, with the new help copy and `accessibilityLabel`.

- [ ] **Step 1: Failing tests.**
  - `describeNotification season_recap fall`
  - `… year`
  - `… singulars and no winners`
  - The render test covers the kind.
  - The settings test finds `Recaps`.
- [ ] **Step 2:** Implement.
- [ ] **Step 3:** Run `npx vitest run lib/notifications.test.ts supabase/functions/deliver-notifications app/__tests__/<settings test>` and `npx tsc --noEmit` → PASS.
- [ ] **Step 4:** Commit `feat(recap): season recap alert and email, Recaps setting`.

### Task 3: Season share image

**Files:** `20261208110000_season_recap_image.sql`; `supabase/tests/database/fixtures/season_recap_image.test.sql`; `supabase/functions/night-recap/{index,logic}.ts` (+ tests); `api/_recap.ts`; `api/recap/season/[id].ts`; `lib/recap.ts` (+ test).

**Interfaces:**
- **`recap_keys.season_recap_id uuid null references season_recaps on delete cascade`.** The key checks need these changes:
  - `night_recap`'s key check also requires `k.season_recap_id is null`.
  - `game_recap_image`'s check stays `k.event_id = target_event`, so it is already safe. Assert this in a test.
  - Redefine `night_recap` with `create or replace`, the body otherwise identical to `20261207130000`.
- **`issue_season_recap_key(target uuid, viewer uuid) returns text`.** service_role only. Returns null unless the viewer is an active member of the recap's club. The key lives 1 hour.
- **`season_recap_image(target uuid, viewer uuid, recap_key text) returns jsonb`.** service_role only. Allowed for an active member, or a live key whose `season_recap_id = target`. Returns:
  ```json
  { "kind": "…", "label": "…", "group_name": "…", "theme_id": "…", "stats": { … } }
  ```
  `stats.photos` holds up to 4 refs.
- **night-recap:**
  - GET `?season=<uuid>&k=` calls `season_recap_image` and signs up to 4 photos.
  - POST `{action:'season_key', season}` returns `{key}` or 403.
  - In `logic.ts`: `parseSeasonRecapQuery`, `parseSeasonKeyRequest`, `shapeSeasonRecap(raw, photoUrls): SeasonRecap`. Photo paths never leave the function.
- **Vercel:** `api/_recap.ts` gets `fetchSeasonRecap(id, key)`. `api/recap/season/[id].ts` is 1080×1920 and uses the extracted `_recap-tree.ts` helpers.
  - Blocks: theme art, label (or "Your year of mahj" plus subline), group name, stat lines (Global Constraints copy), a 2×2 photo grid, and the "MahjHero" footer.
  - Headers: `private, no-store`, `noindex`. Returns 404 on null.
- **`lib/recap.ts`:** `seasonRecapImageUrl(id, key)`, `fetchSeasonRecapKey(id)`, and `SEASON_RECAP_FILE_NAME = 'season-recap.png'`.

- [ ] **Step 1: Failing tests.**
  - pgTAP:
    - `season_key_issued_only_to_active_member`
    - `season_image_opens_with_its_key`
    - `season_key_never_opens_night_or_game`
    - `night_and_game_keys_never_open_season`
    - `season_image_functions_not_granted_to_authenticated`
  - Unit:
    - `parseSeasonRecapQuery rejects non-uuid`
    - `shapeSeasonRecap keeps four photos and drops paths`
    - `seasonRecapImageUrl builds /api/recap/season/<id>?k=`
- [ ] **Step 2:** Implement.
- [ ] **Step 3:** Run the test commands → PASS, then reset the local DB.
- [ ] **Step 4:** Smoke test with `npx supabase functions serve night-recap`: a member's key returns the recap; a non-member gets 404.
- [ ] **Step 5:** Commit `feat(recap): shareable season recap image`.

### Task 4: Season recap card on the Games tab

**Files:** `lib/season-recap.ts` (+ test); `components/hub/SeasonRecapCard.tsx`; `components/hub/__tests__/SeasonRecapCard.test.tsx`; `app/clubs/[id]/(hub)/games.tsx` (+ its screen test).

**Interfaces:**
- `type SeasonRecap = { id; clubId; kind: 'season'|'year'; label; stats: { games; winners; newMembers; mostHosted: { names: string[]; count: number } | null; photos: {bucket; path}[] } }`
- `fetchSeasonRecap(clubId): Promise<SeasonRecap | null | 'error'>`
- `statLines(stats): string[]`, using the exact Global Constraints copy, with empty lines omitted
- `recapHeading(r): { title: string; subline: string | null }`

**Card:**
- Placement: top of the Games tab list, above the games.
- Load: after the tab's own load, never blocking it. Null or error renders nothing, and a reload error keeps a card already showing.
- Style: Linen & Jade, 16–18px padding, radius 24, Figtree 700 title.
- Photos: a 2×2 grid, signed with the same helpers `GameRecapCard` uses. A failed sign hides that photo only.
- Share: a secondary `Share recap` button following `GameRecapCard`'s share behaviour, with `SEASON_RECAP_FILE_NAME`. It is hidden when no key comes back.

- [ ] **Step 1: Failing tests.**
  - `statLines singulars, plurals, omissions`
  - `recapHeading season and year`
  - `fetchSeasonRecap maps json / null / error`
  - Card: `renders heading, lines and photos`, `hides_empty_stat_lines`, `share hidden without key`
  - Screen: `games tab shows the season card above games`, `no card when rpc returns null`
- [ ] **Step 2:** Implement.
- [ ] **Step 3:** Run the tests, `lib/design-drift.test.ts` and `npx tsc --noEmit` → PASS.
- [ ] **Step 4:** Commit `feat(recap): season recap card on the group's Games tab`.

### Task 5: Visual tests, QA Pass, dev, PR (controller)

- [ ] **Step 1:** Add visual cases:
  - Games tab with a fall recap (all lines + 4 photos)
  - Games tab with a year recap and no host/winner lines
  
  Re-record the `club-settings` baselines for the `Recaps` label. View the PNGs. Reset the local DB.
- [ ] **Step 2:** Full run: tsc, `npm test`, `npm run test:db`, `npm run test:visual`.
- [ ] **Step 3:** QA Pass:
  - Update Scenario 15-1 and 15-8 for the `Recaps` label and help text. Keep their data-ids.
  - Add Scenario 16, "Season recap", with new ids.
  - Update the footer and subtitle.
  - Publish with `edit_version`.
- [ ] **Step 4:** Push migrations `20261208090000`+ to dev. Deploy `night-recap` and `deliver-notifications` to dev.
- [ ] **Step 5:** Open the PR to `main`, bind it, and note the Dec 21 deadline in the body.
