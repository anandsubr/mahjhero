/**
 * The mahjhero.com Home hero: a real Mahj Night page, in the Dottie & the
 * Sparrows theme, as a guest with the link sees it on a phone.
 *
 * Everything on the screenshot is the app's own UI over a night seeded in the
 * LOCAL Supabase through the app's own doors: create_mahj_night as a signed-in
 * host, then RSVPs through the mahj-night edge function, the way a guest with
 * no account would. Nothing is mocked.
 *
 * Needs, in this order:
 *   1. the local stack:            npx supabase start
 *   2. the edge function:          npx supabase functions serve mahj-night --no-verify-jwt
 *   3. a web export built against the local stack (same as the visual suite):
 *        EXPO_PUBLIC_SUPABASE_URL="$SUPABASE_LOCAL_URL" \
 *        EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY="$SUPABASE_LOCAL_ANON_KEY" \
 *        npx expo export -p web
 *   4. SUPABASE_LOCAL_URL, SUPABASE_LOCAL_ANON_KEY, SUPABASE_LOCAL_SERVICE_ROLE_KEY
 *      (printed by `npx supabase status`), then:
 *        npx tsx scripts/marketing-hero.ts
 *   5. afterwards: npx supabase db reset --local
 *
 * Writes marketing/assets/hero-event.png.
 */
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { chromium } from 'playwright';

const ROOT = join(__dirname, '..');
const OUT = join(ROOT, 'marketing', 'assets', 'hero-event.png');
const PORT = 4180;

function env(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Set ${name} (see npx supabase status).`);
  return v;
}

const url = env('SUPABASE_LOCAL_URL');
const anonKey = env('SUPABASE_LOCAL_ANON_KEY');
const serviceKey = env('SUPABASE_LOCAL_SERVICE_ROLE_KEY');
// Same guard as e2e/session.ts: the service key must never reach a hosted project.
const host = new URL(url).hostname;
if (host !== '127.0.0.1' && host !== 'localhost' && host !== '::1') {
  throw new Error(`Refusing to seed a non-local Supabase: ${url}`);
}

/** The night's date: the Saturday before Christmas, or a week out if that has passed. */
function nightDate(): string {
  const target = new Date('2026-12-19T12:00:00Z');
  const weekOut = new Date(Date.now() + 7 * 86_400_000);
  const d = target > weekOut ? target : weekOut;
  return d.toISOString().slice(0, 10);
}

const GUESTS = [
  { name: 'Marisol', isBeginner: true, isTeacher: false },
  { name: 'Joan', isBeginner: false, isTeacher: true },
  { name: 'Priya', isBeginner: true, isTeacher: false },
  { name: 'Denise', isBeginner: false, isTeacher: false },
  { name: 'Hannah', isBeginner: false, isTeacher: false },
];

async function seed(): Promise<string> {
  const admin = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
  const tag = randomBytes(4).toString('hex');
  const email = `hero-host-${tag}@example.test`;
  const password = randomBytes(18).toString('base64url');
  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (createError || !created.user) throw new Error(`createUser: ${createError?.message}`);
  const { error: nameError } = await admin
    .from('profiles')
    .update({ display_name: 'Ellie Hart' })
    .eq('id', created.user.id);
  if (nameError) throw new Error(`profile: ${nameError.message}`);

  const hostClient = createClient(url, anonKey, { auth: { autoRefreshToken: false, persistSession: false } });
  const { error: signInError } = await hostClient.auth.signInWithPassword({ email, password });
  if (signInError) throw new Error(`sign in: ${signInError.message}`);

  const { data, error } = await hostClient.rpc('create_mahj_night', {
    night_name: 'Holiday Mahj Night',
    event_date: nightDate(),
    start_time: '18:30',
    duration_minutes: 180,
    place_address: '12 Oak Lane, Maplewood',
    area_label: 'Maplewood',
    table_count: 2,
    theme: 'dottie',
    beginners: true,
    host_note: 'Cookies and cocoa. Bring a set if you have one.',
    night_timezone: 'America/New_York',
    sets: 2,
    money: 'quarters',
    money_text: '',
  });
  if (error || !data) throw new Error(`create_mahj_night: ${error?.message}`);
  const token = (data as { link_token: string }).link_token;

  // Guests RSVP through the public door, with no account.
  for (const g of GUESTS) {
    const res = await fetch(`${url}/functions/v1/mahj-night`, {
      method: 'POST',
      headers: { apikey: anonKey, 'content-type': 'application/json' },
      body: JSON.stringify({
        token,
        name: g.name,
        email: `${g.name.toLowerCase()}-${tag}@example.test`,
        status: 'going',
        isBeginner: g.isBeginner,
        isTeacher: g.isTeacher,
        bringsSet: false,
        hasCard: false,
        secret: null,
      }),
    });
    if (!res.ok) throw new Error(`RSVP ${g.name}: ${res.status} ${await res.text()}`);
  }
  return token;
}

async function waitForServer(base: string) {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(base);
      if (r.ok) return;
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`static server did not start on ${base}`);
}

async function main() {
  const token = await seed();
  const server = spawn('npx', ['serve', 'dist', '-l', String(PORT), '-s'], { cwd: ROOT, stdio: 'ignore' });
  const base = `http://127.0.0.1:${PORT}`;
  try {
    await waitForServer(base);
    const browser = await chromium.launch();
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      locale: 'en-US',
      timezoneId: 'America/New_York',
    });
    await page.goto(`${base}/e/${token}`);
    await page.getByText('Hosted by Ellie').waitFor({ timeout: 30_000 });
    await page.getByText('Beginners welcome').waitFor();
    // Let the theme art finish loading.
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(500);
    await page.screenshot({ path: OUT, clip: { x: 0, y: 0, width: 390, height: 780 } });
    await browser.close();
    console.log(`Wrote ${OUT}`);
  } finally {
    server.kill();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
