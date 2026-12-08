import { expect, test, type Page } from '@playwright/test';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import path from 'node:path';
import { shapePage } from '../supabase/functions/mahj-night/logic';
import { mintSession, setDismissedGuides, storageKeyFor } from './session';

/**
 * Real app screenshots for mahjhero.com (marketing/assets/how/*.png), taken
 * from the production web build against the LOCAL Supabase stack, the same
 * way e2e/visual.spec.ts runs. Not a regression suite: nothing is compared,
 * the PNGs are written straight into marketing/assets/.
 *
 * Opt-in only, so `npm run test:visual` is unaffected:
 *
 *   MARKETING_SHOTS=1 npx playwright test e2e/marketing-shots.spec.ts
 *
 * (with SUPABASE_LOCAL_* exported, as in docs/testing.md). Run
 * `npx supabase db reset` afterwards.
 *
 * The night is created through the real create_mahj_night RPC (the form,
 * for create.png) and the guests RSVP through the real submit_rsvp RPC.
 * The event page itself is served by the mahj-night edge function, which
 * the visual stack does not run, so its GET is answered here by doing what
 * that function does: event_page for this host, then its shapePage (which
 * runs the real seating plan from supabase/functions/_shared/seating.ts).
 *
 * Sample names are first names only. Never open the cue-card drawer.
 */

const SUPABASE_URL = process.env.SUPABASE_LOCAL_URL ?? '';
const ANON_KEY = process.env.SUPABASE_LOCAL_ANON_KEY ?? '';
const OUT = path.join(__dirname, '..', 'marketing', 'assets', 'how');
const THEMES_OUT = path.join(__dirname, '..', 'marketing', 'assets', 'themes');

// The night in every shot: Saturday, Dec 19 2026, 7pm New York (the
// config pins the browser to America/New_York, which the form sends as the
// night's timezone). The server refuses a night that has already started,
// so move this forward if these shots are retaken after that date.
const NIGHT_DATE = '2026-12-19';
const NIGHT_TITLE = 'Holiday Mahj Night';
// "Today" for the form's date picker, and a moment mid-night for the game.
const FORM_NOW = '2026-12-08T16:00:00Z';
const DURING_NIGHT = '2026-12-20T00:20:00Z';
const HOST_NAME = 'Ellie';

// Guests, in RSVP order. 5 yeses + the host = 6 going on 2 tables with 1 set:
// the host's one-set-short warning shows.
const GUESTS: { name: string; level: 'new' | 'played' | 'teach' }[] = [
  { name: 'Marisol', level: 'teach' },
  { name: 'June', level: 'new' },
  { name: 'Priya', level: 'played' },
  { name: 'Ruth', level: 'new' },
  { name: 'Dee', level: 'new' },
];

test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });

/** Local-only service-role client; same hostname guard as e2e/session.ts. */
function adminClient(): SupabaseClient {
  const serviceRole = process.env.SUPABASE_LOCAL_SERVICE_ROLE_KEY;
  if (!SUPABASE_URL || !serviceRole) throw new Error('Set SUPABASE_LOCAL_URL and SUPABASE_LOCAL_SERVICE_ROLE_KEY.');
  const hostname = new URL(SUPABASE_URL).hostname;
  if (hostname !== '127.0.0.1' && hostname !== 'localhost' && hostname !== '::1') {
    throw new Error(`Refusing to seed against a non-local URL: ${SUPABASE_URL}`);
  }
  return createClient(SUPABASE_URL, serviceRole, { auth: { autoRefreshToken: false, persistSession: false } });
}

/** A client acting as the signed-in host, so RPCs run under their auth.uid(). */
function hostClient(accessToken: string): SupabaseClient {
  const hostname = new URL(SUPABASE_URL).hostname;
  if (hostname !== '127.0.0.1' && hostname !== 'localhost' && hostname !== '::1') {
    throw new Error(`Refusing to act as the host against a non-local URL: ${SUPABASE_URL}`);
  }
  return createClient(SUPABASE_URL, ANON_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });
}

async function settle(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);
}

type Host = { userId: string; accessToken: string };

async function signInHost(page: Page): Promise<Host> {
  const session = await mintSession(`marketing-${Date.now()}@example.com`);
  const admin = adminClient();
  const { error } = await admin.from('profiles').update({ display_name: HOST_NAME }).eq('id', session.user_id);
  if (error) throw new Error(`host name: ${error.message}`);
  await setDismissedGuides(session.user_id, 'all');
  const key = storageKeyFor(SUPABASE_URL);
  await page.addInitScript(
    ([k, s]) => window.localStorage.setItem(k, JSON.stringify(s)),
    [
      key,
      {
        access_token: session.access_token,
        refresh_token: session.refresh_token,
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        token_type: 'bearer',
      },
    ] as const,
  );
  return { userId: session.user_id, accessToken: session.access_token };
}

/** Answers the mahj-night GET the way the edge function does, for this host. */
async function serveEventPage(page: Page, host: Host | null) {
  const admin = adminClient();
  await page.route('**/functions/v1/mahj-night**', async (route) => {
    const cors = {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': '*',
      'access-control-allow-methods': 'GET, POST, OPTIONS',
    };
    if (route.request().method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: cors });
      return;
    }
    const token = new URL(route.request().url()).searchParams.get('token') ?? '';
    const { data, error } = await admin.rpc('event_page', { token, secret: null, viewer: host?.userId ?? null });
    if (error || !data) {
      await route.fulfill({ status: error ? 500 : 404, headers: cors, body: '{}' });
      return;
    }
    const shaped = { ...shapePage(data as Record<string, unknown>), warm_up: null, date_poll: null };
    await route.fulfill({
      status: 200,
      headers: { ...cors, 'content-type': 'application/json' },
      body: JSON.stringify({ page: shaped }),
    });
  });
}

async function createNight(host: Host, themeId = 'dottie'): Promise<{ clubId: string; eventId: string; token: string }> {
  const { data, error } = await hostClient(host.accessToken).rpc('create_mahj_night', {
    night_name: NIGHT_TITLE,
    event_date: NIGHT_DATE,
    start_time: '19:00',
    duration_minutes: 180,
    place_address: '123 Sample Street, Suwanee, GA',
    area_label: 'Suwanee',
    table_count: 2,
    theme: themeId,
    beginners: true,
    host_note: '',
    night_timezone: 'America/New_York',
    sets: 1,
    money: 'quarters',
    money_text: '',
    source: null,
  });
  if (error || !data) throw new Error(`create_mahj_night: ${error?.message}`);
  const r = data as { club_id: string; event_id: string; link_token: string };
  return { clubId: r.club_id, eventId: r.event_id, token: r.link_token };
}

async function rsvpGuests(token: string) {
  const admin = adminClient();
  for (const [i, g] of GUESTS.entries()) {
    const { error } = await admin.rpc('submit_rsvp', {
      token,
      rsvp_name: g.name,
      rsvp_email: `${g.name.toLowerCase()}@example.com`,
      rsvp_status: 'going',
      beginner: g.level === 'new',
      teacher: g.level === 'teach',
      bringing_set: false,
      card: false,
      client_ip: `203.0.113.${10 + i}`,
    });
    if (error) throw new Error(`submit_rsvp ${g.name}: ${error.message}`);
  }
}

/** Scrolls the screen's ScrollView so `selector` sits `offset` px from the top. */
async function scrollTo(page: Page, selector: string, offset = 12) {
  await page.locator(selector).first().evaluate((el, off) => {
    const scroller = document.querySelector('[data-testid="screen-scroll"]') as HTMLElement;
    const top = el.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
    scroller.scrollTop = top - off;
  }, offset);
}

test.describe('marketing shots: how hosting works', () => {
  let host: Host;

  test.beforeEach(async ({ page }) => {
    test.skip(!process.env.MARKETING_SHOTS);
    host = await signInHost(page);
  });

  test('create: the Host a Mahj Night form, filled in', async ({ page }) => {
    test.skip(!process.env.MARKETING_SHOTS);
    await page.clock.setFixedTime(new Date(FORM_NOW));
    await page.goto('/nights/new?src=marketing_shots');
    await expect(page.getByText('Host a Mahj Night').first()).toBeVisible();
    await page.getByLabel('Name the night').fill(NIGHT_TITLE);
    await page.getByLabel('Date').fill(NIGHT_DATE);
    await page.getByLabel('Address').fill('123 Sample Street, Suwanee, GA');
    await page.getByLabel('Area to show on the invite').fill('Suwanee');
    await expect(page.getByLabel('Name the night')).toHaveValue(NIGHT_TITLE);
    await page.getByLabel('Name the night').blur();
    await settle(page);
    await page.screenshot({ path: path.join(OUT, 'create.png') });
  });

  test('share: the host lands on "Your night is ready"', async ({ page }) => {
    test.skip(!process.env.MARKETING_SHOTS);
    await serveEventPage(page, host);
    const night = await createNight(host);
    await page.goto(`/e/${night.token}?created=1`);
    await expect(page.getByText('Your night is ready')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Share link' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Copy link' })).toBeVisible();
    await settle(page);
    await scrollTo(page, '[data-testid="night-facts"]', 16);
    await settle(page);
    await page.screenshot({ path: path.join(OUT, 'share.png') });
  });

  test('plan: the guest list and seating plan', async ({ page }) => {
    test.skip(!process.env.MARKETING_SHOTS);
    await serveEventPage(page, host);
    const night = await createNight(host);
    await rsvpGuests(night.token);
    await page.goto(`/e/${night.token}`);
    const plan = page.getByTestId('seating-plan');
    await expect(plan).toBeVisible();
    await expect(page.getByText(/You have 6 going and 1 set\./)).toBeVisible();
    await expect(plan.getByText('(new)', { exact: false }).first()).toBeVisible();
    await expect(plan.getByText('(teaches)', { exact: false })).toBeVisible();
    await settle(page);
    // Both cards together are taller than the phone, so grow the window to
    // fit them (the app scrolls an inner div, so a clip beyond the window
    // would come back blank) and clip from Guest list to the plan's end.
    const list = page.getByText('Guest list', { exact: true });
    const listBox = await list.boundingBox();
    const planBox = await plan.boundingBox();
    if (!listBox || !planBox) throw new Error('no boxes');
    const needed = planBox.y + planBox.height - listBox.y + 64;
    await page.setViewportSize({ width: 390, height: Math.max(844, Math.ceil(needed) + 200) });
    await settle(page);
    await scrollTo(page, 'text=Guest list', 40);
    await settle(page);
    // The Guest list card is the heading's parent; 12px of page either side
    // of the two cards (they sit 14px from their neighbours).
    const l = (await list.locator('..').boundingBox())!;
    const p = (await plan.boundingBox())!;
    const top = Math.max(0, l.y - 12);
    await page.screenshot({
      path: path.join(OUT, 'plan.png'),
      clip: { x: 0, y: top, width: 390, height: Math.ceil(p.y + p.height + 12 - top) },
    });
  });

  test('night: the game screen round bar with the practice round', async ({ page }) => {
    test.skip(!process.env.MARKETING_SHOTS);
    const night = await createNight(host);
    await rsvpGuests(night.token);
    // The host takes a seat at table 1 through the real booking RPC, so the
    // bar reads "Start round 1" for their table.
    const client = hostClient(host.accessToken);
    const { data: tables, error: tErr } = await client
      .from('event_tables')
      .select('id, position')
      .eq('event_id', night.eventId)
      .order('position');
    if (tErr || !tables?.length) throw new Error(`event_tables: ${tErr?.message}`);
    const { error: bErr } = await client.rpc('commit_booking', {
      target_event: night.eventId,
      players: [host.userId],
      preferred: tables[0].id,
      allow_split: true,
    });
    if (bErr) throw new Error(`commit_booking: ${bErr.message}`);

    await page.clock.setFixedTime(new Date(DURING_NIGHT));
    await page.goto(`/clubs/${night.clubId}/events/${night.eventId}`);
    const bar = page.getByTestId('round-bar');
    await expect(bar).toBeVisible();
    await expect(bar.getByText('Practice round: open hands')).toBeVisible();
    await expect(bar.getByText('Start round 1 · 15 min')).toBeVisible();
    await settle(page);
    await page.screenshot({ path: path.join(OUT, 'night.png') });
  });
});

test.describe('marketing shots: new to mahjong', () => {
  test('rsvp: the signed-out RSVP card, "I\'m new" picked', async ({ page }) => {
    test.skip(!process.env.MARKETING_SHOTS);
    // A guest has no session: the host only creates the night.
    const session = await mintSession(`marketing-${Date.now()}@example.com`);
    const host: Host = { userId: session.user_id, accessToken: session.access_token };
    await adminClient().from('profiles').update({ display_name: HOST_NAME }).eq('id', host.userId);
    const night = await createNight(host);
    await page.route('**/functions/v1/mahj-night**', async (route) => {
      const cors = {
        'access-control-allow-origin': '*',
        'access-control-allow-headers': '*',
        'access-control-allow-methods': 'GET, POST, OPTIONS',
      };
      if (route.request().method() === 'OPTIONS') {
        await route.fulfill({ status: 204, headers: cors });
        return;
      }
      const token = new URL(route.request().url()).searchParams.get('token') ?? '';
      const { data, error } = await adminClient().rpc('event_page', { token, secret: null, viewer: null });
      if (error || !data) {
        await route.fulfill({ status: error ? 500 : 404, headers: cors, body: '{}' });
        return;
      }
      const shaped = { ...shapePage(data as Record<string, unknown>), warm_up: null, date_poll: null };
      await route.fulfill({
        status: 200,
        headers: { ...cors, 'content-type': 'application/json' },
        body: JSON.stringify({ page: shaped }),
      });
    });
    await page.goto(`/e/${night.token}`);
    const card = page.getByTestId('rsvp-form');
    await expect(card).toBeVisible();
    await expect(card.getByText('How much have you played?')).toBeVisible();
    await card.getByText("I'm new", { exact: true }).click();
    await settle(page);
    await scrollTo(page, '[data-testid="rsvp-form"]', 40);
    await settle(page);
    // Start 10px above the card, in the gap under the "Beginners welcome" row,
    // so no line of text is cut at the top edge.
    const box = (await card.boundingBox())!;
    const top = Math.max(0, box.y - 10);
    await page.screenshot({
      path: path.join(OUT, 'rsvp.png'),
      clip: { x: 0, y: top, width: 390, height: 844 - top },
    });
  });
});

test.describe('marketing shots: themes', () => {
  test('jade: the top of a night page in Jade Garden, signed out', async ({ page }) => {
    test.skip(!process.env.MARKETING_SHOTS);
    // A guest has no session: the host only creates the night.
    const session = await mintSession(`marketing-${Date.now()}@example.com`);
    const host: Host = { userId: session.user_id, accessToken: session.access_token };
    await adminClient().from('profiles').update({ display_name: HOST_NAME }).eq('id', host.userId);
    const night = await createNight(host, 'jade');
    await serveEventPage(page, null);
    await page.goto(`/e/${night.token}`);
    const art = page.getByTestId('theme-art-jade');
    await expect(art).toBeVisible();
    const title = page.getByRole('heading', { name: NIGHT_TITLE });
    await expect(title).toBeVisible();
    await settle(page);
    // From the top of the art to just under the name and host line, so the clip stops
    // above the When and Where facts (and so above any address).
    const a = (await art.boundingBox())!;
    // The heading's parent holds the name and the "Hosted by" line.
    const t = (await title.locator('..').boundingBox())!;
    const top = Math.max(0, a.y);
    await page.screenshot({
      path: path.join(THEMES_OUT, 'jade.png'),
      clip: { x: 0, y: top, width: 390, height: Math.ceil(t.y + t.height + 12 - top) },
    });
  });
});
