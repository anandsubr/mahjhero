# mahjhero.com PR B Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add the rest of mahjhero.com:
- How hosting works, with an email sign-up that is stored in a Resend audience;
- New to mahjong;
- Themes;
- a party-guide template, so later guides are a copy and an edit.

**Architecture:**
- The site stays static HTML on the shared `marketing/assets/site.css` and chrome from PR A.
- The email sign-up is one Vercel function in the marketing project (`marketing/api/subscribe.ts`). It calls Resend's REST API with `fetch`, so there are no new dependencies.
- Screenshots of the app come from a Playwright spec that runs only on request, reusing the visual suite's signed-in session helpers. Nothing on them is invented.

**Tech Stack:** static HTML/CSS, Vercel functions (Node, Web `Request`/`Response`), Resend REST API, vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-08-marketing-site-repositioning-design.md` (section "Two PRs" → PR B). The pivot brief's mahjhero.com table: `~/Documents/MahjHero/mahjhero-pivot-brief.md`.

## Global Constraints

- **Primary button.** Every page has exactly one `.btn-primary`: the header's "Host a Mahj Night", with `src=<folder path, '/' and '-' → '_'>_header`. Every other CTA is `.btn-secondary` or a text link. Every app link carries `?src=`, matching `[a-z0-9_]{1,40}`.
- **Page head.** Every page has a `<title>`, a meta description, `og:title`, `og:description`, a 1200×630 `og:image` whose file exists, and a canonical URL ending in `/`.
- **Copy.** Use Group / Host / Co-host, and never club, clubs, organizer or co-organizer. Never write "NMJL" or "official". The brand is MahjHero; the product is "Mahj Night". Never claim to handle money ("MahjHero only shows it").
- **Look.** Linen & Jade tokens only, from `site.css`. Brand art comes only from `marketing/sparrows/img/` and `assets/themes/`. Never invent character details. Names for reference: Dottie, Bea, Kiki, Birdie, Soap the cat, Jojo the magpie.
- **Missing content stays hidden in production.** Nothing visible says "coming soon" or "placeholder". Specifically:
  - the host checklist PDF;
  - the beginner printable;
  - house cards;
  - a shop;
  - The Ranis of Chameli Lane art.
- **Cue cards.** `content/cue-cards.json` is `draft: true`. Pages may say cue cards exist (the Charleston, calling, table manners), but must not quote or screenshot their text.
- **Store links.** The only store link is `https://apps.apple.com/us/app/mahjhero/id6815835948`. There is no Google Play link.
- **Header and footer.** They stay identical to `marketing/_chrome.html` on every page; `marketing/site.test.ts` enforces this. Header CTA src values are the only exception.
- **New pages.** Every new page goes in `PAGES` and `sitemap.xml`, with an OG card in `scripts/marketing-og.ts`.
- **Git.** Stage by explicit path only. Never commit CLAUDE.md, docs/product-brief.md, "social media assets/", marketing/.env.local or marketing/.vercel. End commits with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Decisions taken for this plan (controller's calls; the user said "use your picks")

1. **The checklist PDF doesn't exist yet,** so the How hosting works sign-up is a *hosting tips list*, stored in the Resend audience the brief names. It offers no download.
   - Copy: "Get hosting tips by email". Fine print: "Occasional emails about hosting mahj nights. Unsubscribe anytime."
   - When the PDF arrives, a later change swaps the copy to the checklist and adds the file.
2. **No double opt-in and no confirmation email.** We only store the address, and the page says what the emails will be.
3. **Abuse protection.** There's no shared store for rate limiting on a static project, so the function uses:
   - a hidden honeypot field (`website`);
   - email validation (≤254 characters, one `@`, a dot in the domain);
   - a body cap of 2 KB.

   A duplicate address returns the same success as a new one, so the form never reveals whether an address is on the list.
4. **Privacy page.** It gains one bullet about the email list, and its effective date is bumped to the merge date. Adding a new kind of collection is material.
5. **Themes** lives at `/themes/` and shows the app's two invite themes:
   - Dottie & the Sparrows: art from `assets/themes/dottie/`, linking to the existing `/sparrows/` page, which stays at its URL as the series page.
   - Jade Garden: a screenshot of a real event page in that theme.

   Cue cards get one paragraph linking to New to mahjong. There is no shop or house-cards section.
6. **Footer** links become: Home, How hosting works, New to mahjong, Themes, FAQ, Privacy, Terms, Get the iPhone app, hello@mahjhero.com. "Dottie & the Sparrows" is reached from Themes. The header stays the wordmark plus one CTA.
7. **Screenshots.** They show only the app's own UI over seeded sample data, with obviously sample names. Cue-card text is never on screen.

## Review Focus

1. **Junk sign-ups.** A bot or a typo must produce 400 with no Resend call. A bot that fills the honeypot gets 200 with no Resend call. Tests are in Task 1.
2. **Resend failures.** If Resend is down or misconfigured (missing env vars, 401 or 5xx), the visitor sees "That didn't go through. Try again in a minute." and nothing leaks. Tests are in Task 1, and in Task 2's script test for the error message.
3. **No JavaScript.** A visitor with JavaScript off submits the form as `application/x-www-form-urlencoded`. The function answers 303 to `/how-hosting-works/?joined=1#tips`, and the page shows the thanks line from the query string with CSS `:target`, or simply the anchor. Tests are in Task 1.
4. **Template leaks.** A guide copied from the template must still pass every page check. The template folder itself must never deploy or appear in the sitemap. Tests are in Task 5.
5. **Footer change.** The footer changes on all 9 pages at once. One page left with the old footer fails the chrome test. That check already exists; Task 4 runs it.

---

### Task 1: Email sign-up function

**Files:**
- Create: `marketing/api/subscribe.ts`, `marketing/api/subscribe.test.ts`
- Modify: `marketing/.vercelignore` (add `api/*.test.ts`), `marketing/vercel.json` (only if Vercel needs a `functions` entry for the TS runtime. Check Vercel's docs for a zero-config project with an `api/` folder, and add the minimum).

**Interfaces:**
- Produces: `POST /api/subscribe`. It accepts a JSON body `{ email: string, website?: string, src?: string }` or a form-encoded body with the same fields.
  - JSON replies:
    - `200 {"ok":true}`
    - `400 {"ok":false,"error":"email"}`
    - `405`
    - `413`
    - `502 {"ok":false,"error":"upstream"}`
  - Form replies: `303 Location: /how-hosting-works/?joined=1#tips` on success, and `303 Location: /how-hosting-works/?joined=0#tips` on any failure.
- Export for tests: `handle(req: Request, env: { RESEND_API_KEY?: string; RESEND_AUDIENCE_ID?: string }, fetchImpl?: typeof fetch): Promise<Response>`. The default export is the Vercel handler and calls `handle(req, process.env)`.
- Exports `isValidEmail(s: string): boolean`.

- [ ] **Step 1: Write failing tests.** In `subscribe.test.ts`, use a fake `fetchImpl` that records calls:
  - `isValidEmail`:
    - true for `a@b.co`;
    - false for `''`, `'a'`, `'a@b'`, `'a@@b.co'`, `' a@b.co'` and a 255-character address.
  - `GET` → 405, with no fetch call.
  - A JSON body over 2048 bytes → 413.
  - Invalid email → 400 `{"ok":false,"error":"email"}`, with no fetch call.
  - Honeypot `website:"x"` with a valid email → 200 `{"ok":true}`, with no fetch call.
  - Valid email → exactly one fetch:
    - to Resend's create-contact endpoint for `RESEND_AUDIENCE_ID`;
    - with `Authorization: Bearer <key>`;
    - with a body containing the lower-cased, trimmed email and `unsubscribed:false`.
    - Reply: 200.
  - Resend answers that the contact already exists (whatever status Resend uses; check the docs) → 200.
  - Resend answers 500, or the fetch throws → 502 `{"ok":false,"error":"upstream"}`.
  - Missing `RESEND_API_KEY` → 502, with no fetch call.
  - Form-encoded valid email → 303 with `Location` `/how-hosting-works/?joined=1#tips`.
  - Form-encoded invalid email → 303 to `?joined=0#tips`.
- [ ] **Step 2: Run** `npx vitest run marketing/api/subscribe.test.ts`. Expected: FAIL (module not found).
- [ ] **Step 3: Implement** `handle`, `isValidEmail` and the default export in `marketing/api/subscribe.ts`.
  - Use Resend's REST API as documented at build time. Pin the endpoint and the duplicate-status handling in a comment with the docs URL.
  - Log errors without the email address.
- [ ] **Step 4: Run** the same command, then `npx tsc --noEmit`. Expected: PASS, clean.
- [ ] **Step 5: Commit** `feat(site): hosting-tips sign-up stored in a Resend audience`.

### Task 2: How hosting works page and its screenshots

**Files:**
- Create:
  - `e2e/marketing-shots.spec.ts`
  - `marketing/how-hosting-works/index.html`
  - `marketing/assets/how/{create,share,plan,night}.png`
  - `marketing/assets/subscribe.js`
- Modify:
  - `marketing/site.test.ts` (PAGES)
  - `marketing/sitemap.xml`
  - `scripts/marketing-og.ts` (card `how-hosting`)
  - `marketing/assets/og/how-hosting.png`
  - `marketing/privacy/index.html`
  - `marketing/assets/site.css` (form styles, Linen & Jade tokens only)

**Interfaces:**
- Consumes: `POST /api/subscribe` (Task 1).
- Produces:
  - `e2e/marketing-shots.spec.ts`, which runs only when `MARKETING_SHOTS=1`. Every test calls `test.skip(!process.env.MARKETING_SHOTS)`, so `npm run test:visual` is unaffected. It writes PNGs under `marketing/assets/`.
  - Task 4 adds its own shots to the same spec.

- [ ] **Step 1: Screenshots spec.**
  - Reuse `e2e/session.ts` and the visual suite's seeding helpers. Read `e2e/visual.spec.ts`, its "host a mahj night" and night-page tests, for how a signed-in host and a seeded night are set up. Import or copy the helpers; do not edit `visual.spec.ts`.
  - Capture at 390×844, deviceScaleFactor 2:
    - `create.png`: the Host a Mahj Night form, filled with "Holiday Mahj Night".
    - `share.png`: the host's night page showing the "Your night is ready" card with Share link and Copy link.
    - `plan.png`: the host's Guest list and Seating plan with 2 tables, sample guests marked new, played and teaches, and the one-set-short warning.
    - `night.png`: the game screen's round bar ("Practice round: open hands", then Start round 1). Do not open the cue-card drawer.
  - Sample guest names are first names only, from this list: Ellie, Marisol, June, Priya, Ruth, Ana, Dee.
  - Run: `MARKETING_SHOTS=1 npx playwright test e2e/marketing-shots.spec.ts` (with the SUPABASE_LOCAL_* variables exported, as in docs/testing.md). Afterwards run `npx supabase db reset`.
  - Open every PNG and confirm it shows what is named above, with no cue-card text.
- [ ] **Step 2: Failing guard.** Add `'how-hosting-works/index.html'` to `PAGES` and the URL to `sitemap.xml`. Run `npx vitest run marketing/site.test.ts`. Expected: FAIL (file missing).
- [ ] **Step 3: Page.**
  - Head:
    - Title "How hosting a Mahj Night works | MahjHero".
    - A meta description of 150 characters or fewer.
    - The `how-hosting.png` OG card, built by `npx tsx scripts/marketing-og.ts`.
    - Canonical `https://mahjhero.com/how-hosting-works/`.
  - Body: four numbered steps, each with its screenshot and two or three sentences. Every app claim must be checked against the code, the way PR A's FAQ was.
    1. **Create the night.** Date, place, tables, sets, money line, theme, Beginners welcome.
    2. **Share one link.** Friends RSVP with name and email, no app; only people who say yes see the address.
    3. **Plan the tables.** Tables of four, sets, the waitlist, and the seating plan, which spreads new players out and puts someone experienced at each table when it can.
    4. **The night.** Practice round when Beginners welcome is on; afterwards "Keep playing?" turns it into a group.
  - CTAs: in-page `.btn-secondary` CTAs `src=how_hosting_works_top` and `how_hosting_works_bottom`.
  - Section `id="tips"` holds the sign-up:
    - heading "Get hosting tips by email";
    - an email input with a label;
    - a hidden honeypot input `name="website"` with `tabindex="-1"`, `autocomplete="off"` and `aria-hidden="true"`;
    - a submit `.btn-secondary` "Sign me up";
    - fine print "Occasional emails about hosting mahj nights. Unsubscribe anytime." with a link to `/privacy/`;
    - `<form method="post" action="/api/subscribe">`.
  - `marketing/assets/subscribe.js` enhances the form:
    - fetch with JSON;
    - success replaces the form with "You're on the list.";
    - 400 shows "Check that email address.";
    - anything else shows "That didn't go through. Try again in a minute.";
    - messages go in a `role="status"` element.
  - On load, `?joined=1` or `?joined=0` shows the matching message, for visitors without JavaScript.
  - Mark the page `<!-- DRAFT COPY: for the user's review -->`.
- [ ] **Step 4: Privacy page.** Under what we collect, add one bullet: "**Email list:** if you sign up for hosting tips on mahjhero.com, your email address. We use it only to send those emails, and you can unsubscribe from any of them." Set the page's effective date to today's date.
- [ ] **Step 5: Script test.** Add `marketing/assets/subscribe.test.ts` (jsdom) for the four outcomes and the `?joined=` handling. Also add `assets/*.test.ts` to `.vercelignore`.
- [ ] **Step 6: Run** `npx vitest run marketing/` and `npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 7: Commit** `feat(site): How hosting works, with real app screenshots and the tips sign-up`, staging each file by path.

### Task 3: New to mahjong page

**Files:**
- Create: `marketing/new-to-mahjong/index.html`, `marketing/assets/how/rsvp.png` (add the shot to `e2e/marketing-shots.spec.ts`)
- Modify: `marketing/site.test.ts` (PAGES), `sitemap.xml`, `scripts/marketing-og.ts` (card `new-to-mahjong`), `marketing/assets/og/new-to-mahjong.png`

- [ ] **Step 1:** Add the page to `PAGES` and the sitemap. Run the guard. Expected: FAIL.
- [ ] **Step 2: Shot.** `rsvp.png` is the signed-out RSVP card on a seeded night with Beginners welcome on, showing "How much have you played?" with I'm new picked. Run as in Task 2, then reset the database, then look at the PNG.
- [ ] **Step 3: Page.**
  - Head: title "New to mahjong? Start at a Mahj Night | MahjHero", a description, OG card, canonical URL.
  - Sections:
    - **What a Mahj Night is like for first-timers:**
      - you RSVP with your name and email, no app;
      - you say you're new;
      - the host sees it and the seating plan spreads new players out;
      - a "Beginners welcome" night starts with a practice round with open hands.
    - **Cue cards:** short cards for the Charleston, calling and table manners, in the app on the game screen. Use no screenshot and no quoted card text.
    - **Ask a friend to host:** a `.btn-secondary` that uses `navigator.share` when available and otherwise copies `https://mahjhero.com/?src=new_to_mahjong_share`. Its text is "Send this to a friend who could host". It is a small inline script with no dependencies.
  - CTAs: `src=new_to_mahjong_top` and `new_to_mahjong_bottom`.
  - No beginner printable block.
  - Mark it DRAFT COPY.
- [ ] **Step 4: Run** `npx vitest run marketing/`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(site): New to mahjong`.

### Task 4: Themes page, footer and Home links

**Files:**
- Create: `marketing/themes/index.html`, `marketing/assets/themes/jade.png` (add the shot to the spec), `marketing/assets/og/themes.png`
- Modify:
  - `marketing/_chrome.html` and the footer of every page (all pages in PAGES)
  - `marketing/index.html` (block links)
  - `marketing/sparrows/index.html` (a link back to Themes)
  - `scripts/marketing-og.ts`
  - `marketing/site.test.ts` (PAGES)
  - `sitemap.xml`

- [ ] **Step 1: Failing guard.** Add the page to `PAGES` and the sitemap, and change `_chrome.html`'s footer to the order in Decision 6. Run the guard. Expected: FAIL on the missing page and on every page's footer.
- [ ] **Step 2: Shot.** `jade.png` is the top of a seeded night page (signed out) in the Jade Garden theme, clipped to the header art plus the name. Look at it.
- [ ] **Step 3: Page.**
  - Head: title "Invite themes | MahjHero", a description, OG card, canonical URL.
  - Content:
    - "Every Mahj Night invite has a theme. You pick it when you create the night."
    - Two cards:
      - **Dottie & the Sparrows:** art from `assets/themes/dottie/` (copy the needed file into `marketing/assets/themes/`). Caption taken only from the existing `/sparrows/` page. Link to `/sparrows/`.
      - **Jade Garden:** `jade.png`.
    - One paragraph on cue cards, linking to `/new-to-mahjong/`.
  - CTA: `src=themes_bottom`.
- [ ] **Step 4: Links.** Update the footer on every page to match `_chrome.html`. On Home, link "Host a night" → `/how-hosting-works/` and "Made for new players" → `/new-to-mahjong/`, as text links. On Sparrows, add "← All themes" to `/themes/` near the top.
- [ ] **Step 5: Run** `npx vitest run marketing/`. Expected: PASS.
- [ ] **Step 6: Commit** `feat(site): Themes page and the new footer`.

### Task 5: Party-guide template

**Files:**
- Create: `marketing/guides/_template/index.html`, `marketing/guides/README.md`
- Modify: `marketing/site.test.ts`, `marketing/.vercelignore` (add `guides/_template`, `guides/README.md`)

**Interfaces:**
- The template uses these tokens:
  - `{{SLUG}}` (folder name, kebab-case);
  - `{{SRC}}` (src prefix, `[a-z0-9_]`);
  - `{{TITLE}}`, `{{DESCRIPTION}}`, `{{H1}}`, `{{INTRO}}`;
  - `{{OG}}` (the OG file name);
  - `{{ART}}` and `{{ART_ALT}}`.
- Section bodies are `<!-- EDIT: … -->` comments.

- [ ] **Step 1: Failing tests.**
  - `diskPages()` skips any directory starting with `_`.
  - A new `describe('guide template')`:
    - it fills every `{{TOKEN}}` with sample values (SLUG `sample-guide`, SRC `sample_guide`, an existing OG file and existing art);
    - the filled HTML passes the same per-page checks: one primary CTA with `src=sample_guide_header`, src on every app link, the head tags, chrome equality and no forbidden words.
  - To do this, extract the per-page assertions into `checkPage(rel: string, html: string, srcPrefix: string)` and call it from both places.
  - Also assert: the template has no unfilled `{{` after filling; the sitemap never lists `_template`; `.vercelignore` lists `guides/_template`.
- [ ] **Step 2: Run** the guard. Expected: FAIL.
- [ ] **Step 3: Template.**
  - Copy the holiday guide's structure: header CTA, top and bottom secondary CTAs `{{SRC}}_top` and `{{SRC}}_bottom`, an invite-preview figure using `{{ART}}`, and sections as EDIT comments.
  - There is no printable block. The README says to add one only when a printable file exists.
  - README steps: copy the folder, replace the tokens, add an OG card, add the page to `PAGES` and the sitemap, run the guard, and have the copy reviewed.
- [ ] **Step 4: Run** `npx vitest run marketing/`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(site): party-guide template`.

### Task 6 (controller): verify, QA, PR

- [ ] Run `npx tsc --noEmit`, `npm test`, then `npm run test:visual` with the env exported, then `npx supabase db reset`.
- [ ] Take Playwright screenshots of the new pages at 390 and 1280 wide over `npx serve marketing`. Look at them.
- [ ] QA Pass: this is site-only, with no app behaviour change, so add no app steps. Optionally, add one step for the sign-up form under a site section, if one exists by then.
- [ ] Open the PR. The body lists these deploy steps for the user:
  1. Create a Resend audience "MahjHero hosting tips".
  2. Add `RESEND_API_KEY` and `RESEND_AUDIENCE_ID` to the marketing Vercel project, for Production and Preview.
  3. Merge. No migration.

  It also lists the draft copy to review, the Privacy date bump, and that the tips list replaces the checklist until the PDF exists.
