# Batch 4b: group rhythm — design

Date: 2026-12-05. Source: `~/Documents/MahjHero/mahjhero-pivot-brief.md`, Batch 4,
"Rotating host", "Date poll", "Standing seat and sub list", "Table-swap
suggestion". Decisions below were made with the user in conversation on
2026-12-05.

## Why

The pivot's line is "Host a mahj night. Keep the group going." Batches 1–4a
made the first night easy and turned nights into groups. 4b is about week
two onward: the small, repeated chores that make a regular game die out —
whose house, which date, who's in, who sits where. Each feature removes one
of those chores without adding admin for the person running the group.

## Goals

- **Rotating host:** a group can share hosting; each game asks the next
  person in line, and accepting moves the game to their home.
- **Standing seats:** regulars claim a seat on a repeating game once and are
  booked into every game in it.
- **Date poll:** on any game or Mahj Night, the host can offer alternate
  dates; people vote; one tap moves the game to the winner.
- **Mix tables:** on a game with more than one table, a suggested reseat
  that puts at least one experienced player at each table.

## Non-goals

- **Chip-in links** (Venmo / Cash App). Dropped by the user.
- Dateless nights or games. A game always has a date; the poll offers
  alternates to it (user's call, so the data model doesn't change).
- Group-game recap, milestones, season recap: Batch 4c.
- Automatic timeouts for host turns or polls.

## Anti-goals

- More work for the group's host than today. Every feature here is opt-in
  and has a sensible default when nobody acts.
- Any loosening of RLS. The only new public write is a guest's poll vote,
  through the existing token-gated `mahj-night` edge function.
- A home address leaking onto a public page. Public pages keep showing
  only the area/town, as now.
- Club-scale machinery (no rankings, no fairness scoring of hosts).

## Constraints

- Expo Router + React Native Web, Supabase (RLS, security-definer RPCs,
  pgTAP), Deno edge functions, vitest, Playwright visual tests.
- Linen & Jade design rules (`docs/design/RULES.md`, `lib/design-drift.test.ts`;
  nothing under 16px; one terracotta filled element per screen; DM Serif
  headings never bold).
- Batch rules from the brief: hide, don't delete; keep pieces generic
  (attached to events/groups, not "Mahj Night" specifically).
- Every user-facing change updates the MahjHero QA Pass artifact
  (see `CLAUDE.md`).
- Migrations go to dev before handover; to prod before merging.

## How things work today (what this builds on)

- A **group** is a `clubs` row (`kind = 'group'`); a **Mahj Night** is a
  `clubs` row with `kind = 'event'` holding one game. Both have `events`.
- "Host" today is a **group role** (`club_members.role` in `host`,
  `co_organizer`; `is_club_organizer`). A game has `created_by` but no
  "host of this game".
- **Repeating games:** `event_series` rows; `materialize_event_series()`
  (cron) and `materialize_one_series(series, …)` insert future `events`
  with `series_id`. Per-occurrence edits are recorded as overrides.
- **Bookings:** `booking_groups` + `bookings`; seats placed by the single
  placement rule (`event_free_seats`, `place_booking`); dropouts promote the
  waitlist (`promote_waitlist`, `promotion_offers`).
- **Venues:** `venues` (name, address_line, locality, …,
  `added_by_club_id`, visibility `club`). `create_venue` is organizer-only.
  Every game requires `venue_id`.
- **Editing a game's details** (`update_event`) stamps
  `details_changed_at`, which shows an "Updated" tag. **It does not send an
  alert.**
- **Skill level:** `profiles.skill_level` enum `beginner | intermediate |
  advanced`.
- **Guests on a Mahj Night** RSVP through the `mahj-night` edge function
  (service role, rate limited via `rsvp_attempts`), never directly.

## Approaches considered

**Standing seats.**
1. *(Chosen)* A `standing_seats` table per series; book holders when each
   occurrence is created, and into existing future occurrences on claim.
   Reuses bookings, seat counts and the waitlist unchanged.
2. Compute "who's in" at read time from standing seats + bookings. Rejected:
   bypasses seat counts, the waitlist and every screen that reads bookings.

**Rotating host.**
1. *(Chosen)* A rotation list per group plus two fields on `events`
   (asked host, accepted host). No timer: an unanswered ask just waits; the
   group's host can step in.
2. A timed offer that expires and passes on, like `promotion_offers`.
   Rejected: more machinery than a group of friends needs.

**Date poll.**
1. *(Chosen)* Options and votes attached to the `events` row, so one design
   covers group games and Mahj Nights. Members vote via RLS'd RPC; guests
   vote through `mahj-night`.
2. A separate poll object that later becomes a game. Rejected by the user:
   it needs dateless games.

**Mix tables.**
1. *(Chosen)* Compute the suggestion on the device; apply it all at once
   with a small new RPC (see §4). Nothing new stored.
2. A server-side `suggest_reseat` RPC. Not needed: the data is all already
   on the game screen, and the suggestion is advisory.

## Design

### 1. Rotating host (PR 4b-1)

**Setting.** Group settings gain a "Hosts rotate" switch
(`clubs.hosts_rotate boolean default false`). When it's on, a "Host
rotation" section lists the rotation in order.

**Joining the rotation.** Any member can tap "Add me to the rotation". The
first time, they save their home as a place: name (default "<First name>'s
place"), address, town. This creates a `venues` row for the group through a
new definer function (`save_my_home_venue`), because `create_venue` is
organizer-only. A member can edit their place or leave the rotation. The
group's host/co-organizers can reorder the list and remove people.

Data: `host_rotation (club_id, profile_id, position, venue_id, added_at)`,
primary key `(club_id, profile_id)`. Readable by group members; written only
by definer functions.

**Asking.** `events` gains:
- `host_asked_id uuid null` — who is being asked to host this game.
- `host_id uuid null` — who accepted.
- `host_passed_ids uuid[] default '{}'` — who passed on this game.

*One ask at a time (builder's call, approved with this doc).* Only the
group's **soonest upcoming game that has no host yet** carries an ask.
Series materialization creates several games at once (a 42-day window), so
asking on insert would send one person several alerts. Instead, the ask is
(re)computed whenever that "soonest unhosted game" changes: a game is
created, a host accepts, everyone passes, a game is cancelled, or "Hosts
rotate" is switched on (existing future games are then eligible). Later
games wait their turn and show no ask.

Who is asked: the person after the **most recent accepted host** (latest
`starts_at` among games with `host_id`, past or future) in rotation order,
wrapping around, skipping anyone in this game's `host_passed_ids`. If no
game has had a host yet, position 1. Someone who passed is not moved up
for next time: the rotation continues from whoever accepted. The asked
person gets an alert (`host_turn`, new notification kind: in-app +
push/email through `deliver-notifications`).

**Answering** (on the game screen, only the asked person sees the buttons):
- *Accept* → `host_id` set, game's `venue_id` set to their saved place
  (through the same details path as `update_event`, so the "Updated" tag and
  series override behave as for any edit). Everyone else sees "Priya's
  hosting" in the facts card place row.
- *Pass* → added to `host_passed_ids`; the next person is asked. They keep
  their position for the following game.
- If everyone passes, `host_asked_id` is null and the game keeps its place.
  The group's host sees "Nobody's hosting yet" and can pick someone or leave
  it.
- The group's host can always reassign the ask by hand.

**Display.** Before an answer, members see "Whose house is next? Priya's
turn." on the game screen. On public Mahj Night pages only the town/area is
shown, as today; the address is never public.

**Turning it off** stops new asks; games already accepted keep their host
and place.

### 2. Standing seats (PR 4b-1)

**Where.** On a repeating game (`series_id` not null), the game screen shows
"Hold my seat every week" (wording follows the series frequency:
"every week", "every other week", "every month"). Claimed first come, first
served.

**Limit** *(builder's call)*. A series holds at most as many standing seats
as one of its games has places: `table_count × 4` for assigned tables,
`capacity` for open seating (no limit when `capacity` is null). When full,
the button is replaced by "Standing seats are full". **Invite-only series
have no standing seats**: members can't book themselves there today, and a
standing seat would bypass the host's invites.

Data: `standing_seats (series_id, profile_id, claimed_at)`, primary key
`(series_id, profile_id)`. Readable by group members; written by definer
functions `claim_standing_seat`, `release_standing_seat` (self, or an
organizer releasing anyone's).

**Booking.**
- On claim: the holder is booked into every future occurrence of the series
  that exists and isn't started/cancelled, using the normal booking path.
  If an occurrence is full, they join its waitlist.
- On occurrence creation (`materialize_one_series`): holders are booked in
  `claimed_at` order before the game is visible to others. Holders beyond
  capacity (if capacity dropped) go on the waitlist.
- Booking as `standing` is marked (`bookings.source = 'standing'`, new
  column, default `'manual'`) so the screen can show it and release can find
  it.

**Missing one game.** "Can't make it?" on one game cancels that booking
only; the waitlist moves up as today. The standing seat stays.

**Releasing.** "Give up my standing seat" removes the standing seat and
cancels the holder's *standing* bookings in future occurrences (manual
bookings are left alone); each cancellation runs the existing waitlist
promotion. The group's host can release anyone's from the same section.

**Series changes.** Ending or shortening a series deletes standing seats
for it when the series ends; occurrences already cancelled follow the
existing "series shortening tells the booked" path.

### 3. Date poll (PR 4b-2)

**Offering.** On a game the host can edit (group game or Mahj Night), the
host taps "Offer other dates" and adds 1–3 alternate start times. The
game's current date is always option 1.

Data:
- `event_date_options (id, event_id, starts_at, created_at)`; the current
  date is not stored as an option row — it is implicit.
- `event_date_votes (option_id null, event_id, voter_profile_id null,
  voter_name text null, voter_secret text null, created_at)` where
  `option_id null` means "the current date". A member's vote has
  `voter_profile_id`; a guest's has `voter_name` + a `voter_secret` held on
  their device. One row per (voter, option).

**Voting.** "Which dates work for you?" — each voter ticks every date that
works (multi-choice). Counts show next to each date. Members vote in the
app (definer RPC `vote_event_dates`). Anyone with a Mahj Night link can vote
on the public night page with their name, through a new `mahj-night` action
reusing the RSVP rate limit; their secret lets them change their ticks
later from the same device.

**Choosing.** The host sees the counts and taps "Move to <date>" on any
option (or "Keep <current date>"). Either closes the poll (options and votes
deleted). Moving changes `starts_at` (keeping duration) through
`update_event`, and sends a new alert `event_date_moved` to everyone booked
(members) and an email to Mahj Night guests whose RSVP is yes or maybe.
*(Builder's call.)* Bookings and RSVPs are kept as they are on the new
date; people who can't make it use "Can't make it?" or change their RSVP.
The date-moved email gets its own allowance (one per RSVP per move, sent
from the server), not the 3-per-RSVP / 10-per-address limit
`claim_rsvp_email_slot` applies to guest-triggered emails, so no guest
silently misses the move. A host could move a night repeatedly, so moves
are limited to 3 per event per day.

**Limits.** Options must be in the future and on different start times; at
most 3 alternates; the poll is hidden once the earliest option has passed.
A series occurrence moved by the poll becomes an override, like any edit.

### 4. Mix tables (PR 4b-2)

**Where.** Host-only button "Mix tables" on a **group game's** screen when
it has 2+ assigned tables and at least 2 confirmed seated players, before
the game is over. *(Builder's call.)* Not on Mahj Nights: their seating runs
on RSVPs with its own suggested plan (`supabase/functions/_shared/seating.ts`,
using "I'm new" and "can teach"), which already does this job.

**Suggestion** (pure function `suggestReseat` in `lib/`):
- Input: tables (capacity), confirmed bookings with their booking group
  (people who booked together), each player's `skill_level`.
- People who booked together stay together.
- Experienced = `intermediate` or `advanced`. First place one experienced
  player (or group containing one) at each table, then fill to balance
  table sizes, preferring to leave people where they are (fewest moves).
- If there are fewer experienced players than tables, say so ("Not enough
  experienced players for every table") and still balance.

**Showing.** A sheet lists each table with its suggested players; moved
players are marked. "Shuffle again" gives another valid arrangement.
"Use this seating" applies it in one step through a new organizer-only RPC
`apply_table_plan(event, [{booking, table}])` *(builder's call)*: moving
bookings one at a time with `place_booking` fails when two full tables swap
players, and parking a booking on "any table" first would let the waitlist
take the freed seat mid-apply. The RPC checks every table's capacity on the
final arrangement, moves only confirmed bookings of that game, and fails as
a whole if anything changed since the suggestion was made. "Never mind"
closes the sheet. Nothing about the suggestion is stored.

## Notifications added

- `host_turn` — to the asked person (4b-1).
- `event_date_moved` — to booked members; guests by email (4b-2).

Both go through `notification_outbox` → `deliver-notifications`, with copy
in the existing style.

## PR split

- **4b-1:** rotating host + standing seats. Branch off `main`.
- **4b-2:** date poll + Mix tables. Stacked on 4b-1 or off `main` after it
  merges.

Each PR: migrations + pgTAP, vitest, visual baselines where screens change,
QA Pass updated, migrations pushed to dev before handover.

## Left to the builder

- Exact copy beyond the phrases above, within the existing voice.
- Where the "Offer other dates" entry point sits (game screen vs edit form).
- Order of booking holders vs. other members when an occurrence is
  materialized at reduced capacity (claim order is the default).
- `suggestReseat` tie-breaking and the shuffle's randomness.
