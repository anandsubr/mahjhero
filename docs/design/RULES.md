# MahjHero design rules

The design system is **Linen & Jade**. The source of truth is
`docs/design/linen-jade/theme-linen-jade.css` and its README, mirrored in
`lib/theme.ts`. "Drift" is anything that breaks it.

This file exists because screens drifted (filled rust pills, a pink hosting
chip, a dark group header, repeated counts, text under 16px) and design had
to step in (`docs/design/drift-fixes/`, Nov 2026). It records the rules, and
where a later decision overrides the Linen & Jade README, so the two never
disagree again. `lib/design-drift.test.ts` enforces the mechanical ones.

## 1. Colour
- No hard-coded colours (`#hex`, `rgb(`, `rgba(`) outside `lib/theme.ts`.
  If nothing fits, ask design for a token; don't invent one in a screen.
- Text on a dark or filled ground is `colors.onDark` (warm cream), never pure
  white.
- Role tokens, not raw ramp steps, for the things that drifted:
  - `colors.primary` / `primaryLip` / `onPrimary` / `primaryPressed`: the
    one primary action.
  - `colors.selectedFill` / `selectedText`: a selected chip or segment.
  - `colors.statusDot` / `statusText`: role labels ("Hosting", "Going").

## 2. Terracotta discipline
Filled terracotta (`accent-500`) appears only on:
- the app icon / logo tile (accent-700 lip);
- **the one primary action button** on a screen: accent-500 fill, accent-700
  lip, **ink label**, Figtree 700, 19px+;
- small decorative marks: the notification dot, the Dots and 中 tile glyphs.

Never more than one filled terracotta element on a screen besides the logo.
Terracotta *text* is `accent-700` (the weekday above a date, "Past games ›").

## 3. Selection
- **Top-level navigation** is the bottom bar (`components/BottomBar.tsx`):
  Games | + Host a game | Groups. Active in ink, inactive muted, no pill.
  Only top-level screens draw it; pushed screens never do.
- **In-screen tabs** (group: Board / Games / Photos / Members): icon + label,
  active ink with a 3px ink underline, one divider under the row.
- **Segmented / chip controls**: avoid them. Where one remains, the selected
  segment is `selectedFill` (neutral-100) raised with `shadow.sm` and an ink
  label inside a `surface` track. Never a terracotta fill.
- A selected calendar day, an "on" switch (`components/Toggle.tsx`, GameForm's
  switch) or an "on" toggle button is ink.

## 4. Status and counts
- A role is a plain label, not a chip: an 8px dot and a word, Figtree 600 16px,
  after the seat count. Jade (`statusDot` / `statusText`) for your own
  commitment ("Hosting", "Going"); muted for the rest ("Maybe", "Waitlist",
  "Invited").
- Seats read "1 of 8 seats", not "1/8" with an icon.
- Keep a count only when it's actionable: unread notifications, or the door
  list's "To check 3" / "Unpaid 2" filter chips that a host works through at
  the door. No tab badges, "(3)" on Home filters or "3 games" on sections.
- Ratios read in words: "1 of 4 seated", "3 of 4 here", not "1/4".

## 5. Type
- DM Serif Display 400 for the wordmark, screen titles, section headings and
  the big date numerals. **Never bold it.**
- Everything else is Figtree: 700 card titles (19px), 600 labels and tabs
  (16px), 400 running copy (18px). Helper text 16px in `textMuted`.
- **Nothing under 16px.** Sanctioned exceptions: the weekday caps above a
  date numeral (14px, per the drift brief), and the Messages screens' small
  type (approved earlier).

## 6. Layout
- Screens sit on `bg`. No dark headers (the group header's cover is hidden).
- Game cards: `neutral-100`, ~24px radius, `shadow.sm`, 16–18px padding,
  12px apart. One shared component, `components/GameRow.tsx`.
- Empty states: the three-tile fan (`components/TileFan.tsx`), a DM Serif
  heading, one muted line.
- "Add to calendar" lives on a game's screen, where there's one game to add.

## Amendments to the Linen & Jade README
Decided Nov 2026 with the drift brief; these win over the README.

| README said | Now |
|---|---|
| Primary buttons: accent-700 fill, cream text | accent-500 fill, accent-700 lip, ink label (cream on accent-500 is 2.75:1) |
| Hosting tags: accent-200 blush chip | jade dot + "Hosting" label |
| Group header: cover photo with an accent-2-900 scrim (accent-2-800 with no photo) | header on `bg`; Cover hidden in Group settings (data kept) |
| Skill chip in Members: 12px | 16px floor (next batch) |

## The guard
`lib/design-drift.test.ts` scans `app/` and `components/` for hard-coded
colours, a bolded DM Serif, `fontSize` under 16 and `accent-700/800` fills.
Today's exceptions are counted per file in `lib/design-drift-baseline.json`.
The test fails if any count rises or a new file appears. When you clean a
file, lower its count:

```
UPDATE_DRIFT_BASELINE=1 npx vitest run lib/design-drift.test.ts
```

and commit the smaller baseline. The goal is an empty file.

## Status (Nov 2026)
Both cleanup batches are done (PRs #97 and the batch-2 follow-up). The
baseline holds only sanctioned exceptions:
- `components/messages/*`: the Messages screens' approved small type.
- `components/GameRow.tsx`: the 14px weekday caps over the date numeral.
- `components/MahjongTile.tsx`: the tile's own label and selected fill.
- accent-700 fills that aren't selection or actions: `ErrorBanner`,
  `InAppBrowserBanner`, `UnreadBadge`, `ThreadAvatar` (a group's avatar),
  `MessageGroup` (your own message bubble).

Anything new must not add to that list.
