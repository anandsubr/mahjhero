# mahjhero.com repositioning, PR A (holiday first): Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Reposition mahjhero.com around "Host a mahj night. Keep the group going." This PR ships the new Home, the holiday mahj night guide and the FAQ. Every CTA opens the app's create flow, survives sign-in, and is counted by source. Public event pages get a "Made with MahjHero" footer.

**Architecture:**
- The site stays static HTML. It has one shared Linen & Jade stylesheet, `marketing/assets/site.css`, and the header and footer are repeated on every page. A vitest suite guards the rules for every page.
- The app gets four changes:
  - a narrow widening of `safeReturnPath`
  - a `src` reader that falls back to storage
  - a `source` argument on `create_mahj_night`, stored on `events.source`
  - a footer on the public event screen

**Tech Stack:** static HTML/CSS (Vercel project `marketing/`), Expo Router + RN Web, Supabase (pgTAP), vitest, Playwright, `@vercel/analytics`.

**Spec:** `docs/superpowers/specs/2026-12-08-marketing-site-repositioning-design.md`

## Global Constraints

- **Branch:** `feat/marketing-site-reposition`, off `main`. The PR targets `main`.
- **Staging:** stage files by explicit path only. Never commit `CLAUDE.md`, `docs/product-brief.md` or `social media assets/`. No prettier.
- **Copy:** use Group/Host and never club/organizer; spell the brand MahjHero; write "Mahj Night". Never use "NMJL" or "official". Never imply MahjHero handles money.
- **Primary CTA:** the text **Host a Mahj Night** on every page. URL `https://app.mahjhero.com/nights/new?src=<page>_<slot>`, where `src` matches `^[a-z0-9_]{1,40}$`.
- **Event footer:** exact copy `Made with MahjHero · Host your own Mahj Night`. It links to `https://mahjhero.com/?src=event_footer`.
- **Site look:** Linen & Jade tokens copied from `docs/design/linen-jade/theme-linen-jade.css`. Art from `marketing/sparrows/img/` may be used as illustration. Body text is 16px or larger.
- **App look:** `docs/design/RULES.md`. `lib/design-drift.test.ts` must pass and its baseline may only shrink.
- **Missing content:** anything not supplied (checklist PDF, holiday printable) is left out of production, not shown as a placeholder. The contact address is `hello@mahjhero.com`.
- **SEO:** each page has `<title>`, `meta description`, `og:title`, `og:description`, `og:image` (1200×630 PNG under `marketing/assets/og/`) and `link rel=canonical` (trailing `/`). `marketing/vercel.json` sets `{"cleanUrls": true, "trailingSlash": true}`.
- **Migrations:** use the timestamp range `20261209090000`–`20261209100000`. Nothing new is granted to anon. `events.source` is in no public reader.
- **Commands:**
  - unit tests: `npx vitest run <path>`
  - database: `npm run test:db`, then `npx supabase db reset --local`
  - types: `npx tsc --noEmit`
  - visual: `npm run test:visual`

## Review Focus

1. **A signed-out visitor taps the CTA, signs in with a code, and must land on the create form with `src` still known, not on Home.** Test: `nights new redirects to sign-in with next` in Task 2, plus `safeReturnPath accepts /nights/new?src=` in Task 2.
2. **A junk or hostile `src`** (`?src=<script>`, a 500-character value, `?src=a&src=b`) must be dropped, never stored or echoed. Test: `readSrc rejects junk` in Task 2, plus `create_mahj_night rejects bad source` in Task 1.
3. **The shipped iOS 1.0.1 calls `create_mahj_night` without `source` and must keep working.** Test: `create_without_source_still_works` in Task 1.
4. **A page added later without the CTA, the OG tags or the shared header.** Test: the `marketing/site.test.ts` per-page loop in Task 4.
5. **The host viewing their own event page must not see the "Host your own" footer, and guests must.** Test: `footer hidden for host, shown for guest` in Task 3.

---

### Task 1: `events.source` and `create_mahj_night(source)`

**Files:**
- Create: `supabase/migrations/20261209090000_mahj_night_source.sql`
- Create: `supabase/tests/database/fixtures/mahj_night_source.test.sql`
- Modify: `supabase/tests/database/portable/grants.test.sql`, only if the function's identity arguments appear there.

**Interfaces:**
- Produces: `create_mahj_night(...existing 14 args..., source text default null)`. It returns what it returns today. It writes `events.source`.
- Produces: the view `analytics.mahj_nights_by_source(source text, week date, published int)`. Null `source` reads as `'direct'`.

- [ ] **Step 1: Failing pgTAP tests.**
  - `create_without_source_still_works`: call with only the 14 existing named args, then check that `events.source is null`.
  - `create_stores_source`: `source => 'home_hero'` stores `'home_hero'`.
  - `create_mahj_night rejects bad source`: `'Bad Src!'` and a 41-character value both store null. Don't raise, so a bad tag never blocks a host.
  - `source_not_in_public_readers`: the public event-page RPC's returned json has no `source` key. Find that RPC in `20261128130000`/`20261129110000`.
  - `by_source_view_counts_published`: create two nights with source and one without, and the view groups them.
- [ ] **Step 2:** Run `npm run test:db` → the new file FAILS.
- [ ] **Step 3: Write the migration.**
  - `alter table public.events add column source text`.
  - Drop the current `create_mahj_night` overload, taking its exact body from `20261129110000_mahj_night_planner.sql`.
  - Recreate it unchanged except for the trailing `source text default null`.
  - Normalise with `case when source ~ '^[a-z0-9_]{1,40}$' then source end`.
  - Re-apply the same revoke/grant lines as before.
  - Create the view in the private `analytics` schema the same way `20261130120000_activation_views.sql` does, with the same grants.
- [ ] **Step 4:** Run `npm run test:db` → PASS. Then run `npx supabase db reset --local`.
- [ ] **Step 5:** Commit `feat(site): record where a Mahj Night was started from`.

### Task 2: CTA source and sign-in return in the app

**Files:**
- Create: `lib/marketing-source.ts` and `lib/marketing-source.test.ts`
- Modify:
  - `lib/start.ts` (`safeReturnPath`) and its test
  - `app/nights/new.tsx`
  - `lib/mahj-nights.ts` (`createMahjNight` passes `source`) and its test
  - `app/_layout.tsx`: remember `src` on any route, web only

**Interfaces:**
- Consumes: the Task 1 RPC arg `source`.
- Produces:
  - `readSrc(value: unknown): string | null`. Accepts `^[a-z0-9_]{1,40}$`. For an array, takes the first element only.
  - `rememberSrc(src: string | null, now?: number): void`. On web only, writes `localStorage['mahjhero.src'] = {src, at}`. No-op elsewhere.
  - `recallSrc(now?: number): string | null`. Returns the stored value if it is less than 7 days old.
  - `createMahjNight(input & { source?: string | null })`.

- [ ] **Step 1: Failing tests.**
  - `readSrc rejects junk`: `'<script>'`, `''`, 41 characters, `'Home'` and `undefined` give null. `'home_hero'` and `['a_b','c']` give `'a_b'`.
  - `recallSrc expires after 7 days`.
  - `rememberSrc is a no-op off web`.
  - `safeReturnPath accepts /nights/new?src=`:
    - Accepts `/nights/new` and `/nights/new?src=holiday_guide_top`.
    - Rejects `/nights/new?src=<x>`, `/nights/new?next=//evil`, `/nights/newx` and `/nights/abc`.
    - The existing cases are unchanged.
  - `nights new redirects to sign-in with next`: signed out, with `src=home_hero`, the screen redirects to `/sign-in?next=%2Fnights%2Fnew%3Fsrc%3Dhome_hero`.
  - `create passes source`:
    - A submit after `src` came from the query sends `source: 'home_hero'`.
    - With no query and a remembered value, it sends the remembered one.
    - With neither, it sends `null`.
  - `create_started fires once with src`: mock `@vercel/analytics`'s `track`.
- [ ] **Step 2:** Run `npx vitest run lib/marketing-source.test.ts lib/start.test.ts lib/mahj-nights.test.ts app/__tests__/<nights-new test>` → FAIL.
- [ ] **Step 3: Implement.**
  - `track('create_started', { src: src ?? 'direct' })` fires once on mount, for signed-in users only.
  - Keep any `safeReturnPath` widening exact. It is the only new allowed path.
- [ ] **Step 4:** Rerun the Step 2 tests, then `npx tsc --noEmit`, then `lib/design-drift.test.ts` → PASS.
- [ ] **Step 5:** Commit `feat(site): Host a Mahj Night links survive sign-in and carry their source`.

### Task 3: "Made with MahjHero" footer on the public event page

**Files:**
- Modify: `app/e/[token].tsx`
- Create: `components/night/MadeWithFooter.tsx`, placed next to the other night components (adjust the folder to where those live)
- Create: the matching component test

**Interfaces:**
- Produces: `<MadeWithFooter />`. It has no props. It renders the Global Constraints copy, linking to `https://mahjhero.com/?src=event_footer`. Muted Linen & Jade text, 16px. It is not themed.

- [ ] **Step 1: Failing tests.**
  - `footer hidden for host, shown for guest`: `page.tier === 'host'` renders no footer. A guest tier and a signed-out tier render it.
  - The link href and copy are exact.
- [ ] **Step 2:** Run the test → FAIL.
- [ ] **Step 3: Implement.**
  - Render the footer at the very bottom of the event screen's scroll content, below the themed area. On web, open the link in the same tab.
  - Don't touch `api/e/[token].ts`, the OG image or emails.
- [ ] **Step 4:** Run the test, then `lib/design-drift.test.ts`, then `npx tsc --noEmit` → PASS.
- [ ] **Step 5:** Commit `feat(night): Made with MahjHero footer on the public event page`.

### Task 4: Site foundation, shared chrome and the page guard

**Files:**
- Create:
  - `marketing/assets/site.css`
  - `marketing/vercel.json`
  - `marketing/robots.txt`
  - `marketing/sitemap.xml`
  - `marketing/site.test.ts`
  - `marketing/_chrome.html`: the canonical header and footer snippets, between `<!-- chrome:header -->`/`<!-- /chrome:header -->` and `<!-- chrome:footer -->`/`<!-- /chrome:footer -->` markers
- Modify: `marketing/privacy/index.html`, `marketing/terms/index.html`, `marketing/sparrows/index.html`. Re-head and re-foot them with the shared chrome and stylesheet. Their content is unchanged.

**Interfaces:**
- Produces:
  - The CSS classes that later pages use: `.site-header`, `.site-footer`, `.btn-primary` (the one terracotta-filled button per page), `.btn-secondary`, `.section`, `.card`, `.season-strip`.
  - The chrome markers above.
  - The header contains the primary CTA slot. Each page sets its own `src` in it.

- [ ] **Step 1: Write `marketing/site.test.ts` (vitest, reads the files from disk).** For every `marketing/**/index.html` except under `.vercel`:
  - **Primary button:** exactly one element with class `btn-primary`, with text `Host a Mahj Night` and an href matching the CTA pattern.
  - **App links:** every `href` to `app.mahjhero.com` has a valid `src`.
  - **Head tags:** `<title>`, `meta[name=description]`, `og:title`, `og:description` and `og:image` are present. The `og:image` file exists in `marketing/`, and `link[rel=canonical]` ends in `/`.
  - **Chrome:** the header and footer blocks between the markers equal `_chrome.html`'s blocks, ignoring the header CTA's `src` value.
  - **Forbidden words:** visible text (with tags stripped) has no `/\bclubs?\b|organi[sz]er|NMJL|\bofficial\b/i`.
  - **Wiring:** links `assets/site.css`, and includes the Vercel Web Analytics script `/_vercel/insights/script.js`.
  - **Sitemap:** `sitemap.xml` lists exactly the pages that exist.
- [ ] **Step 2:** Run `npx vitest run marketing/site.test.ts` → FAIL. The current pages break it.
- [ ] **Step 3: Implement.**
  - Copy the token values from `theme-linen-jade.css` into `site.css` custom properties.
  - Use Figtree for body text and the same heading face the app uses.
  - Lay out mobile first, with a max content width around 1080px.
  - Re-chrome privacy, terms and sparrows. Sparrows keeps its art; its old Caprasimo/terracotta styles go.
- [ ] **Step 4:** Run `npx vitest run marketing/site.test.ts` → PASS for the three re-chromed pages. Home fails until Task 5, which is expected. Note which pages fail in the report.
- [ ] **Step 5:** Commit `feat(site): Linen & Jade foundation and the page guard`.

### Task 5: Home, holiday guide, FAQ and OG images

**Files:**
- Rewrite: `marketing/index.html`
- Create:
  - `marketing/guides/holiday-mahj-night/index.html`
  - `marketing/faq/index.html`
  - `scripts/marketing-og.ts`: Playwright renders HTML templates at 1200×630 to `marketing/assets/og/{home,holiday,faq,sparrows,privacy,terms}.png`
  - `scripts/marketing-hero.ts`: captures a seeded local Mahj Night page in the Dottie theme to `marketing/assets/hero-event.png`
- Modify: `marketing/sitemap.xml`, and the `og:image` paths in the Task 4 pages.

**Interfaces:**
- Consumes: the Task 4 classes and chrome.
- CTA `src` values:
  - Home: `home_header`, `home_hero`, `home_bottom`
  - Guide: `holiday_guide_header`, `holiday_guide_top`, `holiday_guide_bottom`
  - FAQ: `faq_header`, `faq_bottom`
  - Sparrows, Privacy, Terms: `sparrows_header`, `privacy_header`, `terms_header`
  - Only one per page carries `btn-primary`; the rest use `btn-secondary` or text links.

- [ ] **Step 1: Home.**
  - Headline `Host a mahj night. Keep the group going.`
  - The hero uses `assets/hero-event.png`.
  - Three blocks:
    - **Host a night**
    - **Keep the group playing**: friends, Call for a 4th, the waitlist
    - **Made for new players**: cue cards
  - A `.season-strip` linking to `/guides/holiday-mahj-night/`.
  - Each block's claims must match features in the app today. Check them against `app/` before writing.
- [ ] **Step 2: Holiday guide.**
  - A short how-to covering:
    - when to send the invite
    - tables of four, and what happens when RSVPs pass a table
    - beginners and cue cards
    - food
    - money norms, described as something the host shows guests
  - A themed invite preview built from `marketing/sparrows/img/christmas.webp`.
  - No printable block.
  - Copy is a draft. Add an HTML comment at the top: `<!-- DRAFT COPY: for the user's review -->`.
- [ ] **Step 3: FAQ.**
  - Topics:
    - free for guests
    - no app needed to RSVP
    - money norms (shown, never handled)
    - privacy (private links, no full address on the public page or link preview, not indexed)
    - what a Mahj Night is
    - turning a night into a group
  - Verify each answer against the code (`app/e/[token].tsx`, `api/e/[token].ts`, the RSVP flow) and cite the files in the report.
  - Same DRAFT comment as the guide.
- [ ] **Step 4: Images.** Run both scripts. Commit the PNGs, and view every PNG yourself.
- [ ] **Step 5:** Run `npx vitest run marketing/site.test.ts` → PASS for all six pages.
- [ ] **Step 6: Visual check.**
  - Open each page at 390px and 1280px wide, through Playwright screenshots into the scratchpad. Don't commit them.
  - View every screenshot.
  - Report: no horizontal scroll; one terracotta-filled element per page; nothing under 16px in body copy.
- [ ] **Step 7:** Commit `feat(site): Home, holiday mahj night guide and FAQ`.

### Task 6: Verify, QA Pass, dev, PR (controller)

- [ ] **Step 1: Full run.** `npx tsc --noEmit`, `npm test`, `npm run test:db`, then `npx supabase db reset --local`, then `npm run test:visual`.
  - If `app/e` baselines change because of the footer, re-record them and view the PNGs.
- [ ] **Step 2: QA Pass edits.**
  - Add steps to the Mahj Night scenario:
    - the guest sees the footer; the host doesn't
    - signed out, the site CTA leads to sign-in and then the create form
  - Use new data-ids, and update the footer count and `data-progress-for`.
- [ ] **Step 3: Push to dev.** Push migration `20261209090000` to dev. No edge functions change.
- [ ] **Step 4: Open the PR to `main`.** The body must list:
  - **The deploy order:** migration to prod, then merge (the app needs the new arg).
  - **The marketing project:** it deploys from `marketing/` on its own Vercel project. Check how that project deploys before claiming "auto".
  - **For the user:** enable Web Analytics on the marketing Vercel project, and review the draft copy.
