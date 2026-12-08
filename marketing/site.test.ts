// @vitest-environment node
// Guard over the static marketing pages. Every page in PAGES must carry the
// shared chrome, exactly one primary CTA, the SEO tags and no club-era words.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = __dirname;
const ORIGIN = 'https://mahjhero.com';

export const PAGES = [
  'index.html',
  'guides/holiday-mahj-night/index.html',
  'faq/index.html',
  'new-to-mahjong/index.html',
  'how-hosting-works/index.html',
  'privacy/index.html',
  'terms/index.html',
  'sparrows/index.html',
  'themes/index.html',
  'watch/index.html',
];

// Pages whose src prefix is not their folder path (the plan names them).
const SRC_PREFIX: Record<string, string> = {
  'guides/holiday-mahj-night/index.html': 'holiday_guide',
};

const APP_STORE_URL = 'https://apps.apple.com/us/app/mahjhero/id6815835948';
// Phrases that may contain a forbidden word. Stripped before the regex runs.
const ALLOWED_PHRASES = ['Brunch Club'];

function diskPages(dir = ''): string[] {
  const out: string[] = [];
  for (const e of readdirSync(join(ROOT, dir), { withFileTypes: true })) {
    if (e.name === '.vercel' || e.name === 'node_modules') continue;
    if (e.isDirectory() && e.name.startsWith('_')) continue; // templates, never pages
    const rel = dir ? `${dir}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...diskPages(rel));
    else if (e.name === 'index.html') out.push(rel);
  }
  return out;
}

const read = (rel: string) => readFileSync(join(ROOT, rel), 'utf8');
const CTA_RE = /^https:\/\/app\.mahjhero\.com\/nights\/new\?src=([a-z0-9_]{1,40})$/;
const SRC_RE = /^[a-z0-9_]{1,40}$/;
const escapeRe = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Removes allowed phrases whole-word only, so "Brunch Clubs" is not excused. */
export function stripAllowed(text: string): string {
  return ALLOWED_PHRASES.reduce(
    (a, p) => a.replace(new RegExp('\\b' + escapeRe(p) + '\\b(?![a-z\'\u2019])', 'gi'), ' '),
    text,
  );
}
const FORBIDDEN = /\bclubs?\b|organi[sz]er|NMJL|\bofficial\b/i;

function block(html: string, name: string): string | null {
  const m = html.match(new RegExp(`<!-- chrome:${name} -->([\\s\\S]*?)<!-- /chrome:${name} -->`));
  return m ? m[1].trim() : null;
}
const normSrc = (s: string) => s.replace(/(\?src=)[a-z0-9_]*/g, '$1SRC').replace(/\s+/g, ' ');
const attr = (tag: string, name: string) => tag.match(new RegExp(`${name}="([^"]*)"`))?.[1];
const metaContent = (html: string, key: string, val: string) => {
  const tag = (html.match(/<meta\b[^>]*>/g) ?? []).find((t) => attr(t, key) === val);
  return tag ? attr(tag, 'content') : undefined;
};
function visibleText(html: string) {
  return html
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]+>/g, ' ');
}

const chrome = read('_chrome.html');

/** The per-page checks, shared by every real page and the filled guide template. */
function checkPage(rel: string, html: string, srcPrefix: string) {

  it('has exactly one primary button: Host a Mahj Night, with a valid CTA href', () => {
    const prim = html.match(/<a\b[^>]*class="[^"]*\bbtn-primary\b[^"]*"[^>]*>[\s\S]*?<\/a>/g) ?? [];
    expect(prim).toHaveLength(1);
    const [cta = ''] = prim;
    expect(cta.replace(/<[^>]+>/g, '').trim()).toBe('Host a Mahj Night');
    expect(attr(cta, 'href')).toMatch(CTA_RE);
    expect(html.match(/\bbtn-primary\b/g)).toHaveLength(1);
  });

  it('gives every app.mahjhero.com link a valid src', () => {
    const hrefs = [...html.matchAll(/href="(https:\/\/app\.mahjhero\.com[^"]*)"/g)].map((m) => m[1]);
    expect(hrefs.length).toBeGreaterThan(0);
    for (const h of hrefs) {
      const u = new URL(h);
      expect(u.searchParams.getAll('src')).toHaveLength(1);
      expect(u.searchParams.get('src')).toMatch(SRC_RE);
    }
  });

  it('has title, description, OG tags and a canonical ending in /', () => {
    expect(html).toMatch(/<title>[^<]+<\/title>/);
    expect(metaContent(html, 'name', 'description')).toBeTruthy();
    expect(metaContent(html, 'property', 'og:title')).toBeTruthy();
    expect(metaContent(html, 'property', 'og:description')).toBeTruthy();
    const img = metaContent(html, 'property', 'og:image');
    expect(img).toBeTruthy();
    const path = new URL(img!, ORIGIN).pathname;
    expect(path).toMatch(/^\/assets\/og\/[a-z0-9-]+\.png$/);
    expect(existsSync(join(ROOT, path))).toBe(true);
    const canon = (html.match(/<link\b[^>]*>/g) ?? []).find((t) => attr(t, 'rel') === 'canonical');
    expect(canon && attr(canon, 'href')).toMatch(/^https:\/\/mahjhero\.com\/.*\/$|^https:\/\/mahjhero\.com\/$/);
  });

  it('uses the shared header and footer', () => {
    for (const name of ['header', 'footer']) {
      const want = block(chrome, name);
      const got = block(html, name);
      expect(want, `_chrome.html ${name}`).toBeTruthy();
      expect(got, `${rel} ${name}`).toBeTruthy();
      expect(normSrc(got!)).toBe(normSrc(want!));
    }
  });

  it('has no forbidden words in visible text, head copy or alt text', () => {
    const strip = stripAllowed;
    const metas = (html.match(/<meta\b[^>]*>/g) ?? [])
      .filter((t) => /^(description|og:.*|twitter:.*)$/.test(attr(t, 'name') ?? attr(t, 'property') ?? ''))
      .map((t) => attr(t, 'content') ?? '');
    const alts = [...html.matchAll(/\balt="([^"]*)"/g)].map((m) => m[1]);
    const title = html.match(/<title>([^<]*)<\/title>/)?.[1] ?? '';
    for (const t of [visibleText(html), title, ...metas, ...alts]) expect(strip(t)).not.toMatch(FORBIDDEN);
  });

  it('has the header CTA src for this page', () => {
    const prim = html.match(/<a\b[^>]*class="[^"]*\bbtn-primary\b[^"]*"[^>]*>/)![0];
    expect(attr(prim, 'href')).toMatch(new RegExp(`\\?src=${srcPrefix}_header$`));
  });

  it('links only to the App Store (never Google Play) for the app', () => {
    const hrefs = [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1]);
    const store = hrefs.filter((h) => h.includes('apps.apple.com'));
    expect(store.length).toBeGreaterThan(0);
    for (const h of store) expect(h).toBe(APP_STORE_URL);
    expect(hrefs.filter((h) => h.includes('play.google.com'))).toEqual([]);
    expect(html).toContain('>Get the iPhone app</a>');
  });

  it('links the stylesheet and Vercel Web Analytics', () => {
    expect(html).toMatch(/<link\b[^>]*href="\/assets\/site\.css"/);
    expect(html).toContain('/_vercel/insights/script.js');
  });
}

const prefixFor = (page: string) =>
  SRC_PREFIX[page] ?? (page.split('/').slice(0, -1).join('_').replace(/-/g, '_') || 'home');

describe('marketing pages', () => {
  for (const page of PAGES) {
    describe(page, () => {
      checkPage(page, read(page), prefixFor(page));
    });
  }

  it('every index.html on disk is in PAGES', () => {
    expect(diskPages().sort()).toEqual([...PAGES].sort());
  });

  it('sitemap lists exactly the pages that exist', () => {
    const xml = read('sitemap.xml');
    const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]).sort();
    const want = diskPages().map((p) => `${ORIGIN}/${p.replace(/index\.html$/, '')}`).sort();
    expect(locs).toEqual(want);
  });

  it('site.css keeps [hidden] hidden, so a hidden .btn-secondary stays hidden without JavaScript', () => {
    const css = read('assets/site.css');
    expect(css).toMatch(/\[hidden\]\s*\{[^}]*display:\s*none\s*!important/);
    // The rule that would otherwise override the user-agent [hidden] style.
    expect(css).toMatch(/\.btn-secondary\b[^{]*\{[^}]*display:\s*inline-flex/);
  });

  it('vercel.json uses clean URLs with trailing slashes', () => {
    expect(JSON.parse(read('vercel.json'))).toEqual({ cleanUrls: true, trailingSlash: true });
  });
});

describe('forbidden-word allowlist', () => {
  it('excuses "Brunch Club" but still flags "Brunch Clubs"', () => {
    expect(stripAllowed('Our Brunch Club meets')).not.toMatch(FORBIDDEN);
    expect(stripAllowed('Our Brunch Clubs meet')).toMatch(FORBIDDEN);
    expect(stripAllowed('A Brunch Club and a club')).toMatch(FORBIDDEN);
  });
});

describe('guide template', () => {
  const TEMPLATE = 'guides/_template/index.html';
  const SAMPLE: Record<string, string> = {
    SLUG: 'sample-guide',
    SRC: 'sample_guide',
    TITLE: 'How to host a sample mahj night',
    DESCRIPTION: 'A sample description for the guide template.',
    H1: 'How to host a sample mahj night',
    INTRO: 'A sample intro.',
    OG: 'holiday.png',
    ART: 'christmas.webp',
    ART_ALT: 'Sample art description',
  };
  const raw = read(TEMPLATE);
  const filled = raw.replace(/\{\{([A-Z0-9_]+)\}\}/g, (_, k: string) => SAMPLE[k] ?? `{{${k}}}`);

  it('uses only the documented tokens', () => {
    const used = new Set([...raw.matchAll(/\{\{([A-Z0-9_]+)\}\}/g)].map((m) => m[1]));
    expect([...used].sort()).toEqual(Object.keys(SAMPLE).sort());
  });

  it('has no unfilled {{ after filling', () => {
    expect(filled).not.toContain('{{');
  });

  it('points the sample art at a file that exists', () => {
    const src = filled.match(/class="invite-art" src="([^"]+)"/)?.[1];
    expect(src).toBe('/sparrows/img/christmas.webp');
    expect(existsSync(join(ROOT, src!))).toBe(true);
  });

  it('has no visible copy of its own (section bodies are EDIT comments)', () => {
    expect(raw).toMatch(/<!-- EDIT:/);
    const main = raw.match(/<main[\s\S]*?<\/main>/)![0];
    const text = visibleText(main).replace(/\{\{[A-Z0-9_]+\}\}/g, ' ').replace(/\s+/g, ' ').trim();
    expect(text).toBe('Host a Mahj Night Host a Mahj Night'); // the two CTA labels
  });

  it('uses the secondary CTA src values _top and _bottom', () => {
    expect(filled).toContain('?src=sample_guide_top"');
    expect(filled).toContain('?src=sample_guide_bottom"');
  });

  describe('filled with sample values', () => {
    checkPage(TEMPLATE, filled, 'sample_guide');
  });

  it('is never listed in the sitemap', () => {
    expect(read('sitemap.xml')).not.toContain('_template');
  });

  it('is excluded from the deploy by .vercelignore', () => {
    const lines = read('.vercelignore').split('\n').map((l) => l.trim());
    expect(lines).toContain('guides/_template');
    expect(lines).toContain('guides/README.md');
  });
});
