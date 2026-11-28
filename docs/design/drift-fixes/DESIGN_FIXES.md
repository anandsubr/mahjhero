# MahjHero design drift fixes: Home and Club screens

This is a brief for Claude Code working in the `mahjhero` repo (Expo / React Native). The design system is **Linen & Jade**. The source of truth is `docs/design/linen-jade/theme-linen-jade.css` and its README, mirrored in `lib/theme.ts`. "Drift" means anything that breaks Linen & Jade. Two screens have drifted. Fix the drift app-wide, then rebuild the Home screen and the Club screen to match the mockups in `mockups/`.

The mockups use Linen & Jade values and DM Serif Display. They're HTML reference only. Match their layout, hierarchy and token use in React Native. Don't port the HTML.

| File | What it shows |
|---|---|
| `mockups/home.png` / `home.html` | Home (Games tab) |
| `mockups/club.png` / `club.html` | Club → Games tab, with games |
| `mockups/club-empty.png` / `club-empty.html` | Club → Games tab, empty state |
| `mockups/before-home.png`, `mockups/before-club.png` | Current screens, for comparison |

---

## Part 1: Global drift (do this first, app-wide)

Search the whole codebase, not only these two screens.

### 1.1 Colours that aren't tokens

1. **Find every hard-coded colour** (`#xxxxxx`, `rgb(`, `rgba(`) outside `lib/theme.ts`. Replace each one with a theme token. Where nothing matches, flag it in your summary. Don't invent a token.
2. **Filled `accent-700` selection pills** (the rust red behind "Games", "All" and "Upcoming") are drift. Remove them everywhere. Selected states use ink (`text`) as described in 1.3, never a filled red.
3. **Avatars** use the soft avatar pairs (`avatar-1`…`avatar-6`). If the user's own avatar needs one fixed colour, use `accent-2-700` (#2a6a54) with the initial in `bg`, as in the mockup.
4. **The pink "You're hosting" chip** (`accent-200` fill) is replaced by the sage status label in 1.4.
5. **The dark club header** is removed. Club screens sit on `bg` (#faf5ee).

### 1.2 Terracotta discipline

`accent-500` (#df7a55) is used in exactly these places on a screen:

- the app icon / logo tile (with `accent-700` #9e4626 lip)
- the single primary action button (with `accent-700` lip, Figtree 700, 19px+). **Label in `text` (ink), not `bg`:** `bg` on `accent-500` is only 2.75:1 and fails even the large-text minimum, while ink on `accent-500` is 5.18:1. If the Linen & Jade README defines an on-accent text token, use that and check its contrast.
- small decorative marks: notification dot, Dots and 中 tile glyphs

Terracotta *text* uses `accent-700` (#9e4626, 5.77:1 on `bg`), as in the weekday above a date or the "Past games" link. Never put more than one filled terracotta element on a screen besides the logo.

### 1.3 Selection states

- **Top-level navigation:** a bottom tab bar (see 2.1). The active tab is `text` (ink), inactive is `text-muted`. No filled pill behind it.
- **In-screen tabs** (Club: Board / Games / Photos / Members): icon + label. Active is `text` with a 3px ink underline, inactive is `text-muted`. One hairline `divider` under the row.
- **Segmented "All / X / Y" pill controls:** remove them from Home and Club (see Part 2). If any remain elsewhere, restyle the selected segment as a `neutral-100` (#fcf8f4) raised segment with `text` label and `shadow-sm` inside a `surface` (#f1e8dc) track. Don't use a terracotta fill.

### 1.4 Hosting / role status

Replace the "You're hosting" pill with a plain label: an 8px `accent-2-600` (#3b876c) dot followed by "Hosting" in `accent-2-700` (#2a6a54), Figtree 600 16px, placed inline after the seat count. Show it only on games the user hosts.

### 1.5 Type

- The wordmark "MahjHero", screen titles, section headings ("This week", "Upcoming") and the big date numerals use **DM Serif Display 400**. Check every display style resolves to it and that no screen falls back to another serif.
- Never bold DM Serif Display. Remove any `fontWeight` above 400 applied to it.
- Everything else uses Figtree: 700 for card titles (19px), 600 for labels and tabs (16px), 400 for running copy (18px). Helper text is 16px in muted text (#706862). Nothing goes below 16px.

### 1.6 Counts

Remove redundant counts. The current Home shows "3" four times (tab badge, "All (3)", "Hosting (3)", "3 games"). Keep counts only when they're actionable, like unread notifications.

### 1.7 Seats copy

Seat counts read "**1 of 8 seats**", not "1/8" with a people icon.

---

## Part 2: Screen specs

### 2.1 Navigation model

- A **bottom tab bar** appears on top-level screens only: **Games** | **+ Host a game** (centre, terracotta pill button) | **Groups**.
- Any pushed screen (Club, Game detail, Profile, etc.) **hides the bottom bar**. With expo-router, put the tabs in a `(tabs)` group and push detail screens on the parent Stack outside it, or use the equivalent of `tabBarStyle: { display: 'none' }`. That way only one navigation system is on screen at a time.
- The old Games / Groups segmented control at the top of Home is removed. Its job moves to the tab bar.

### 2.2 Home (Games tab): `mockups/home.png`

Top to bottom:

1. **Header row:** logo tile (44px, `accent-500`, `accent-700` lip, `bg` 中), "MahjHero" wordmark in DM Serif Display ~28px, then right-aligned icon buttons for messages and notifications (2.75px stroke line icons in `text`; notification dot in `accent-500`), then the avatar (44px circle, see 1.1).
2. **Section header:** "This week" in DM Serif Display 28px. On the right, one **Calendar** button (`surface` pill, calendar icon + "Calendar" label, Figtree 600 16px) that opens the calendar view. List is the default view, so it has no toggle.
3. **Game cards:** `neutral-100` (#fcf8f4) ground, ~24px radius, `shadow-sm` (built from `neutral-900` #302b27), 16–18px padding, 12px gap between cards.
   - Left column (56px): weekday in `accent-700` Figtree 700 14px caps, day number in DM Serif Display 34px.
   - Body: game title (Figtree 700 19px), group line (a mini tile with the group's glyph + group name in `text-muted`), "time · place" in `text-muted`, then the meta row ("1 of 8 seats" Figtree 600 + Hosting label).
   - Chevron right in muted text.
4. **Removed:** Games/Groups tabs, All/Hosting filter, List/Calendar toggle, the "3 games" count.
5. Group sections by "This week", "Next week" and "Later" as data grows. If the list gets long, split it into "Hosting" and "Playing" sections. Don't bring back a filter control.

### 2.3 Club (pushed screen): `mockups/club.png`, `mockups/club-empty.png`

1. **Header on `bg`** (not dark): back arrow, club name in DM Serif Display ~34px, and a share icon button (`surface` circle) on the right. Under the name, a helper line in `text-muted` (e.g. "12 members").
2. **Group code moves into the share sheet.** The share action opens the native share sheet with the invite link and the code. Remove the "Group code: …" line and the separate Share pill from the header.
3. **Tabs:** Board / Games / Photos / Members, styled as in 1.3 (ink underline, no filled pill).
4. **Games tab, with games:**
   - The All / Upcoming / Past control is removed.
   - Show an "Upcoming" heading (DM Serif Display 28px) and the same game card component as Home, minus the group line, since we're already inside the group.
   - Put a "**Past games ›**" text link at the end of the list in `accent-700` Figtree 600 18px. It pushes a past-games list.
5. **Games tab, empty state:**
   - Three-tile fan (Dots tile at −6°, 發 tile upright, terracotta 中 tile at +5°), using the existing `MahjongTile` component and its Linen & Jade tile colours. 發 is jade `accent-2-700`. The mockup's tile lip is approximate, so use the theme's lip token.
   - Below it, "No games yet" in DM Serif Display 28px and "Pick a night and invite your table." in `text-muted` 18px. Centre both.
6. **Footer:** a full-width "**+ Host a game**" primary button (`accent-500`, `accent-700` lip, ink label, 56px tall, pill). It replaces "Add to calendar".
7. **"Add to calendar"** moves to the Game detail screen, where there's a specific game to add.

---

## Part 3: Acceptance checklist

- [ ] No hex/rgb colours outside `lib/theme.ts` / the Linen & Jade CSS (or each exception is listed in your summary with a reason)
- [ ] No filled `accent-700` selection pills, no `accent-200` hosting chip, no dark screen headers, no leftover Organic values (#f5ead8, #c67139, #201e1d, olive/sage, Caprasimo)
- [ ] At most one filled terracotta element per screen besides the logo
- [ ] DM Serif Display 400 used for wordmark, titles, section headings and date numerals; never bolded
- [ ] Primary button label passes contrast on `accent-500` (ink, or a tested on-accent token)
- [ ] No text under 16px
- [ ] Bottom tab bar visible on Home and Groups, hidden on Club and every other pushed screen
- [ ] Home has no segmented controls or filter pills; Calendar is one button
- [ ] Club header is on `bg`; group code lives in the share sheet
- [ ] Club Games tab: no All/Upcoming/Past control; "Past games" link at the end; empty state matches mockup
- [ ] "Host a game" is the primary action on Home and Club; "Add to calendar" lives on Game detail
- [ ] Screenshot Home and Club (with and without games) on an iPhone-size simulator and compare against `mockups/*.png`

When done, summarise which files changed, any colours you couldn't map to a token, and any other screens where you saw the same drift (segmented pills, rust fills, dark headers). Those are the next batch.
