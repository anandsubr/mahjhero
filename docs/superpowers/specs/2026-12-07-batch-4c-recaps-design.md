# Batch 4c: recaps — design

Status: the user picked "on the app only" for game recaps and said to go ahead on my picks (2026-12-07). Everything below marked **(my call)** is mine and open to correction.

## Intent

"Host a mahj night. Keep the group going." A recap after each game gives the group a reason to come back to the app the next day: who won, what was celebrated, and what's next (who hosts, which date). The season recap does the same thing for a whole quarter. The pivot brief (`~/Documents/MahjHero/mahjhero-pivot-brief.md`, Batch 4) is the source.

## Goals

- A recap for every finished regular group game, visible to the people who played, the morning after.
- Milestone lines that celebrate the group, never rank it.
- A shareable story-sized image, from the same generator and themes as the Mahj Night recap.
- A season recap per group (4c-2).

## Non-goals and anti-goals

- No leaderboard, rankings, streaks or "X is ahead" lines anywhere in a recap. (Brief.)
- No email for game recaps (user's pick, A). A weekly email from MahjHero would be noise.
- No push: the app has no push sending yet (`resolve_notify_channel` always returns email).
- Mahj Nights keep their existing recap. Nothing here changes `night_recap`, the night page or the night follow-up email.
- Nothing from the NMJL card, and the word "NMJL" or "official" never appears in copy (CLAUDE.md rule 4).
- No stakes or money in a recap (rule 5).

## Split

- **4c-1:** group-game recap + milestones. One PR.
- **4c-2:** season recap. One PR, planned after 4c-1 ships.

## Approaches considered

1. **Reuse the night-recap pipeline, keyed by game (chosen).** A new members-only SQL function per game, the existing `night-recap` edge function gets a game branch, and a new image route shares the drawing helpers with the night image. In-app card is native components. Cheapest, and the shared image stays consistent with the night's.
2. **A separate `game-recap` edge function and route.** Cleaner separation, but duplicates auth, photo signing and the shape code for no gain.
3. **Render the card only as the image (no native card).** One surface to build, but the next game's date poll can't be voted on inside an image, and the brief puts the poll "directly under" the recap.

## 4c-1 design

### When and who

- A recap exists for a game when all of these hold: `events.event_type = 'regular'`, `status = 'published'`, the club is `kind = 'group'`, the group's new setting `recaps_enabled` is on, the game has ended, and it had at least one confirmed booking.
- **Timing (my call):** 8am the morning after, in the group's timezone, using the existing `night_morning_after(ends_at, tz)`. There is no "scores are final" moment in the data, and late rounds still show because the card reads live data.
- **Who sees it:** members with a confirmed booking on the game, plus the group's organizers. Same rule the table_rounds RLS already follows for who may see a game's results.
- **Alert:** one in-app alert per player, new outbox kind `game_recap`, queued by a 15-minute cron with a 2-day window (so deploying doesn't back-fill old games) and dedupe key `game_recap:<event>:<profile>`. **Rows are inserted already marked sent, so deliver-notifications never emails them (my call; explicit, not reliant on expiry).** Alert copy: headline "Your game recap", detail "<Group>: who won and what's next." Tapping opens the game.

### The card (in the app, Linen & Jade)

On the game's screen, after the game facts, once the morning-after time has passed (before then, nothing). Not themed: CLAUDE.md limits themes to the event page, OG image, group header and email header. Top to bottom:

1. Milestone lines, if any (see below).
2. Winners: up to 3 first names with their win counts ("Priya · 3 wins"). Hidden when no rounds were recorded. No points, no ordering language beyond the list itself.
3. One photo: the newest image posted in the game's thread; else the newest group photo added between the game's start and the next morning; else none. **(my call)**
4. Next game: its date and "Bea's hosting" / "No host yet". If that game has an open date poll, the existing `DatePollCard` sits right under it so people can vote there.
5. "Share recap" button that opens the story image (web shares or downloads the file; native opens it, as the night recap does today).

### Milestones (computed in SQL, at most one line per kind)

- **Group's 10th, 25th or 50th game.** Count of the group's published, non-cancelled games (any type, so a converted Mahj Night counts as game 1) ending at or before this one. "The group's 25th game!"
- **First win.** A winner of this game with no recorded win in this group before it. If their profile `skill_level` is `beginner`, or they ticked "I'm new" on the Mahj Night that started the group, the line calls it out: "First win for Priya, who joined as a new player!" **(my call: no pronouns in generated copy)**; otherwise "First win for Priya!"
- **One year.** This is the first game at least one year after the group's first game (first game, not `clubs.created_at`, because a converted night's club predates nothing useful). "One year of games together!"
- **First game with the group.** A confirmed player whose first confirmed booking in the group is this game, and who joined after the group's first game. "Welcome to Bea's first game with the group!" Up to 3 names, joined with "and".

### The shareable image

`api/recap/game/[eventId].ts`, 1080×1920 like the night image so it fits a story, but lighter: theme art, group name, date, milestone line, one photo, winners, "Next: <date> at <host>'s". Themed via `nightTheme(club.theme_id)` (falls back to Jade). Access: members who played or organizers, through a short-lived key scoped to the game (new nullable `recap_keys.event_id`), never cached, `noindex`.

### Setting

`clubs.recaps_enabled boolean not null default true`, organizer-only setter `set_club_recaps_enabled`, a toggle in Group settings next to "Warm-up puzzle": "Game recaps — The morning after each game, players see who won and what's next." Off hides the card and stops new alerts.

## 4c-2 design (season recap)

Written 2026-12-07 after 4c-1 shipped; the user said "Start 4c-2" and earlier "go on my picks". The first send is the fall recap on **Dec 21, 2026**, so this must be on prod before then.

### When and what period

- **Season recaps** go out at **9am, group's local time**, on Mar 20, Jun 21, Sep 22 and Dec 21, and cover the season that just ended, from the previous boundary up to this one. Their labels name the season that ended, with the year it ended in: Dec 21 → "Fall 2026", Mar 20 → "Winter 2027", Jun 21 → "Spring 2027", Sep 22 → "Summer 2027". **(my call)**
- **The year recap** goes out at 9am local on **April 1** and covers the 12 months before it. Its heading is "Your year of mahj" with the line "Before the new card comes out". It never mentions NMJL. **(my call: the brief says "the week before the new card, early April" with the same contents; a 12-month window is the only one that isn't a near-copy of the Mar 20 recap.)**
- **A send window of 2 days.** If the job misses 9am, it still sends within the window. After that it skips, so nothing is back-filled on deploy.
- **Which groups:** only `kind = 'group'` groups with recaps on (the 4c-1 switch) and at least one published game that ended in the period. A group with no games gets nothing.

### What it shows (a snapshot, frozen at send time)

- Games played, e.g. "12 games played" or "1 game played". This counts published games of any type that ended in the period.
- Number of different winners, e.g. "5 different winners" or "1 winner". The line is omitted when no rounds were recorded.
- New members, e.g. "3 new members" or "1 new member". These are active members who joined in the period. The line is omitted at 0.
- Most hosted, e.g. "Most hosted: Bea (4)", or on a tie "Most hosted: Bea and Kiki (3 each)" with at most 2 names. It counts `events.host_id`, which is set by rotating hosts. The line is omitted when no game in the period had a host set. This is the one count the brief asks for. There are no ranks or leaderboards beyond it.
- Up to 4 photos, newest first, taken from game-thread images and group photos added in the period.

### Delivery

- **The alert and email go to every active member of the group,** whether or not they played. New outbox kind `season_recap`, handled by the normal deliver-notifications path, so each member gets an email and an in-app alert. **(my call: the user's in-app-only pick was about the weekly game recap. This one comes four or five times a year.)**
  - Alert headline: "Your fall recap", "Your winter recap", "Your spring recap" or "Your summer recap"; for the year recap, "Your year of mahj".
  - Alert detail: "<Group>: <N> games, <M> different winners." With no winners: "<Group>: <N> games."
  - The email uses the same text. Its button, "See the recap", goes to the group's Games tab.
- **Card:** at the top of the group's Games tab, for 14 days after the send. Linen & Jade, not themed.
  - Heading "<Label> recap", e.g. "Fall 2026 recap". For the year recap: "Your year of mahj", then "Before the new card comes out".
  - The stat lines above.
  - A 2×2 photo grid.
  - A secondary "Share recap" button.
- **Share image:** 1080×1920, in the group's theme, made by the same generator. It shows the label, the group name, the stat lines and up to 4 photos. It opens only with a one-hour key scoped to that recap.
- **Setting:** the 4c-1 switch now covers both recaps. Its label changes from "Game recaps" to "Recaps", with the help text "After each game and at the end of each season, members see a recap."

### Access

Active members of the group only. Nothing is granted to anon. The image functions are service-role only. Keys are scoped to one recap: night and game key checks must also ignore season keys.

## Left to the builder

Exact component styling within RULES.md, SQL function internals, test structure.
