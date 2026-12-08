# mahjhero.com repositioning: design

Date: 2026-12-08. Source: the pivot brief (`~/Documents/MahjHero/mahjhero-pivot-brief.md`, section "mahjhero.com") and CLAUDE.md "Marketing site specifics".

## Intent

mahjhero.com still sells the pre-pivot club software:
- The title is "Your club's table, always set.".
- The page says "club" 19 times.
- The buttons go to sign-in.
- It uses the old Caprasimo/terracotta look.

The app is now "Host a mahj night. Keep the group going." The site has to say that and send people straight into creating a Mahj Night.

**User's priority (2026-12-08): holiday hosts first.** Over the next two weeks the site's job is to catch people planning a holiday mahj night and get them to publish one. Pages for testers and the App Store come second. The user said "use your picks" for everything else, so every choice below not attributed to the brief is my call.

## Goals

- Every page's primary button is **Host a Mahj Night**. It opens the web app's create flow, with no install, and is source-tagged.
- A holiday mahj night guide is live as soon as possible. The brief targeted Dec 15.
- Each page has a title, a meta description and an OG image.
- We can count visits, then create-flow starts, then Mahj Nights published, by page and source.
- Every public event page shows "Made with MahjHero · Host your own Mahj Night", linked with `?src=event_footer`.

## Non-goals

- No payments or shop checkout.
- No app download push before the first event is published. That's the brief's rule.
- No blog or CMS.
- No public group directory.

## Anti-goals

Doing any of these would be a failure:
- Any "club" or "organizer" wording.
- "NMJL" or "official" anywhere, including the new-card-party mention.
- Invented artwork or character details.
- A CTA that lands a visitor on sign-in and then drops them on Home instead of the create form.
- Event pages becoming indexable.

## Constraints

- **Copy rules from CLAUDE.md.** Use Group and Host. The brand is spelled MahjHero. A Mahj Night is a "Mahj Night". Never claim to process money.
- **Look.** Linen & Jade. CLAUDE.md: card-series themes style only the event page, OG image, group header and email header. Everything else stays Linen & Jade. Tokens come from `docs/design/linen-jade/theme-linen-jade.css`. Dottie & the Sparrows artwork may appear as illustration, as the brand's characters, the way `/sparrows/` already uses it.
- **Hosting.** `marketing/` is its own Vercel project and serves static files. Privacy and Terms stay at the same URLs.
- **Content from other workstreams is supplied, never invented.** The host checklist PDF, the beginner printable, the holiday printable and real screenshots are not in the repo. Each gets a clearly labelled placeholder until it arrives. The existing art in `marketing/sparrows/img/` (including `christmas.webp`) is real and may be used.

## Approaches considered

1. **Static HTML pages with one shared stylesheet.** This is the pick.
   - One folder per page.
   - `marketing/assets/site.css` holds the Linen & Jade tokens and components.
   - The header and footer HTML is repeated in each page, and a test keeps the copies identical.
   - There is no build step, so the Vercel project and its deploys stay as they are today.
2. **A static-site generator** (Astro or Eleventy) with shared layouts. Shared parts are cleaner, but it adds a build step, a toolchain and Vercel project changes a week before the holiday guide is due.
3. **Serve the site from the Expo web app.** One codebase, but marketing pages would become JS-rendered app routes. That's worse for SEO and first paint, and it couples site deploys to app releases.

Approach 1 fits a 6–7 page site that changes rarely, and it ships fastest. A generator can come later if the party guides multiply.

## The design

### Two PRs, holiday first

- **PR A, "holiday".** This is the urgent one; target live by Dec 12.
  - New Home.
  - Holiday mahj night guide at `/guides/holiday-mahj-night/`.
  - FAQ.
  - The shared stylesheet, header and footer.
  - Source-tagged CTAs.
  - The CTA flow fixes in the app (below).
  - The event-page footer.
  - Analytics wiring.
  - Restyling the existing `/sparrows/`, `/privacy/` and `/terms/` onto the shared header, footer and stylesheet. Their content doesn't change.
- **PR B, "the rest".** This follows PR A.
  - "How hosting works", with the checklist PDF exchanged for an email and stored in a Resend audience.
  - "New to mahjong".
  - "Themes and shop", which absorbs `/sparrows/`, with `/sparrows/` kept as a redirect or alias.
  - A party-guide template so later guides (Galentine's, the new-card party) are a copy and an edit.

### Pages (PR A)

- **Home `/`**
  - Headline "Host a mahj night. Keep the group going." This is from the brief.
  - The hero shows a real event-page screenshot. Until one is supplied, use a labelled placeholder frame, or a capture of a seeded local event page in the Dottie theme.
  - Three blocks, from the brief:
    - **Host a night.**
    - **Keep the group playing**: friends, Call for a 4th, the waitlist.
    - **Made for new players**: cue cards.
  - A seasonal strip at the top links to the holiday guide while the guide is in season.
  - Footer links: Dottie & the Sparrows, Privacy, Terms, a contact email.
- **Holiday mahj night guide `/guides/holiday-mahj-night/`**
  - A short how-to for hosting a holiday mahj night: when to send the invite, how tables of four work, beginners, food, and money norms as a display-only line.
  - A themed invite preview, built from existing art (`christmas.webp`).
  - The printable is a labelled placeholder until supplied.
  - Primary CTA **Host a Mahj Night** at the top and the bottom.
  - Copy is my draft, marked for the user's review.
- **FAQ `/faq/`**
  - Covers: free for guests; no app needed to RSVP; money norms (the app shows them, never handles money); privacy (private links, no full address on the public page, `noindex`); what a Mahj Night is; groups after the night.
  - Answers must match what the app actually does today, checked against the code.

### CTA and the app

- **CTA URL:** `https://app.mahjhero.com/nights/new?src=<page>_<slot>`, for example `home_hero`, `holiday_guide_bottom`, `faq_footer`.
- **Signed-out visitors** (my call, after the builder check):
  - **Today.** `app/nights/new.tsx` redirects them to `/sign-in` with no `next`. `safeReturnPath` in `lib/start.ts` only allows `/(e|j|clubs|messages)/…`, so the visitor lands on Home.
  - **Fix 1.** Redirect to `/sign-in?next=/nights/new` (plus the `src` query).
  - **Fix 2.** Widen `safeReturnPath` to also accept exactly `/nights/new`, optionally with `?src=<[a-z0-9_]{1,40}>`. Nothing else is newly allowed.
  - **Why `next` survives sign-in.** Email sign-in is a typed code (`lib/auth.ts`: no clickable link), so the visitor never leaves the page and `next` survives.
  - **OAuth safety net.** The OAuth round trip on web can lose the query string. So the app also stores `src` in `localStorage` (web only, key `mahjhero.src`, 7-day expiry) the first time any route sees it. The create flow falls back to that stored value. The magic-link `redirectTo` and the Supabase redirect allowlist don't change.
  - **Tests.** Unit tests for `safeReturnPath`, the redirect and the stored-`src` fallback.
- **Source tracking** (my call):
  - **`src` parsing.** The create flow reads `src` (`[a-z0-9_]{1,40}`); anything else is dropped.
  - **Stored source.** `create_mahj_night` gains a trailing parameter `source text default null`, written to a new nullable `events.source text` column.
    - The old function is dropped and recreated with the extra defaulted parameter.
    - PostgREST matches calls by named arguments, so the shipped iOS 1.0.1 build, which doesn't send `source`, keeps working.
    - A pgTAP test checks that a call without `source` still works.
    - Grants on the function are unchanged.
    - `events.source` is not added to any public reader (event page, OG, join preview).
  - **Publish counts.** A view `analytics.mahj_nights_by_source`, in the private `analytics` schema like the existing views, gives counts of published nights by source and week. This is the "server-side event on publish".
  - **`create_started`.** Sent as a Vercel Analytics custom event, best effort: plan limits and ad blockers may under-count it. The authoritative numbers are the publishes in SQL.
  - **No joined report.** There is no joined funnel report: visits are read in Vercel (marketing project), starts in Vercel (app project), and publishes in SQL.
- **Site analytics.** Add the Vercel Web Analytics script to each page. Turning Web Analytics on for the marketing Vercel project is a dashboard step for the user, if it isn't already on.
- **Event-page footer** (my call on placement):
  - **Where.** It's a React footer at the bottom of the public event screen that `/e/:token` renders (the Expo route under `app/e/`), not the server-rendered shell.
  - **Who sees it.** Everyone viewing the public page except the night's host.
  - **Copy.** It reads "Made with MahjHero · Host your own Mahj Night" and links to `https://mahjhero.com/?src=event_footer`.
  - **Not in the OG image or emails.** Event pages stay `noindex`.
  - **Style.** It's Linen & Jade muted text, and sits below the themed area.

### SEO

- Each page gets a `<title>`, a meta description, `og:title`, `og:description`, `og:image` (1200×630) and a canonical URL.
- OG images are static PNGs made once from the brand art. They're produced by a small script that screenshots an HTML template with the repo's Playwright and is checked in.
- Add a `sitemap.xml` and `robots.txt` for mahjhero.com. App event pages are on `app.mahjhero.com` and remain `noindex`.

### Checks

- A vitest test over `marketing/**/*.html` asserts, for every page:
  - exactly one primary CTA reading "Host a Mahj Night", pointing at the create URL with a `src`;
  - every app link carries `src`;
  - title, meta description and `og:image` are present, and the image file exists;
  - the header and footer match the canonical copy;
  - no "club", "organizer", "NMJL" or "official" in visible text.
- The app side gets unit tests for the `src` parsing, the sign-in `next` redirect and the footer render. A pgTAP test covers the `events.source` column and its grants.
- Playwright screenshots of each page at mobile and desktop are viewed by eye before merge.

### Site config and placeholders (my calls)

- **`marketing/vercel.json`:** `cleanUrls: true` and `trailingSlash: true`, matching the existing `/sparrows/`-style links. Canonical URLs end in `/`.
- **`sitemap.xml`** lists only pages that are live.
- **Art:** brand illustration from `marketing/sparrows/img/` is allowed on Home, the guide and OG images, the way `/sparrows/` already uses it.
  - The drift guard (`lib/design-drift.test.ts`) scans only `app/` and `components/`.
  - The site's own CSS uses Linen & Jade tokens; the art is illustration, not theming.
- **Contact email:** `hello@mahjhero.com`, already on the current site.
- **Missing content:** content that hasn't been supplied (checklist PDF, holiday printable) is **hidden in production**, not shown as a visible placeholder. The holiday guide ships without its printable block until the printable arrives.
- **Home hero:** a Playwright capture of a real event page in the Dottie theme, from a local seeded night (real app UI, so nothing invented). The user can swap in their own screenshot later.

## Left to the builder

- Exact section layouts and wording within the copy rules. The holiday guide and FAQ copy go to the user as drafts.
- The OG image compositions, from the existing art.
- Whether `/sparrows/` is restyled in PR A or only re-headed. Content stays the same either way.
