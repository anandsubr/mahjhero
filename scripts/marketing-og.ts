/**
 * Link-preview (OG) images for mahjhero.com: one 1200x630 PNG per page,
 * composed from the Dottie & the Sparrows art in marketing/sparrows/img/ and
 * the page title, in Linen & Jade colours and fonts.
 *
 *   npx tsx scripts/marketing-og.ts
 *
 * Self-contained: the art and the fonts (DM Serif Display and Figtree, from
 * node_modules/@expo-google-fonts) are inlined as data URLs, so the render
 * needs no network and never falls back to Georgia.
 *
 * Writes marketing/assets/og/{home,holiday,faq,how-hosting,new-to-mahjong,themes,sparrows,watch,privacy,terms}.png.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const ROOT = join(__dirname, '..');
const IMG = join(ROOT, 'marketing', 'sparrows', 'img');
const OUT = join(ROOT, 'marketing', 'assets', 'og');
const FONTS = join(ROOT, 'node_modules', '@expo-google-fonts');

type Card = {
  file: string;
  eyebrow: string;
  title: string;
  line: string;
  art: string;
  /** cover fills the art panel; contain shows the whole picture on a plate of its own paper colour. */
  fit: 'cover' | 'contain';
  plate?: string;
};

const CARDS: Card[] = [
  {
    file: 'home',
    eyebrow: 'MahjHero',
    title: 'Host a mahj night. Keep the group going.',
    line: 'Text one link. Friends RSVP without the app.',
    art: 'brunch.webp',
    fit: 'cover',
  },
  {
    file: 'holiday',
    eyebrow: 'Holiday guide',
    title: 'How to host a holiday mahj night',
    line: 'Invites, tables of four, beginners, food and money norms.',
    art: 'christmas.webp',
    fit: 'cover',
  },
  {
    file: 'faq',
    eyebrow: 'MahjHero FAQ',
    title: 'Questions, answered',
    line: 'No app for guests. Private links. Money shown, never handled.',
    art: 'dottie.webp',
    fit: 'contain',
    plate: '#fef2e1',
  },
  {
    file: 'how-hosting',
    eyebrow: 'How hosting works',
    title: 'Host a Mahj Night in four steps',
    line: 'Create the night, share one link, plan the tables, play.',
    art: 'bea.webp',
    fit: 'contain',
    plate: '#fcf3e1',
  },
  {
    file: 'new-to-mahjong',
    eyebrow: 'New to mahjong',
    title: 'New to mahjong? Start at a Mahj Night',
    line: 'No app to RSVP. Beginners welcome. A practice round with open hands.',
    art: 'kiki.webp',
    fit: 'contain',
    plate: '#fdf4e1',
  },
  {
    file: 'themes',
    eyebrow: 'MahjHero',
    title: 'Invite themes',
    line: 'Every Mahj Night invite has a theme.',
    art: 'lineup.webp',
    fit: 'contain',
    plate: '#faf2e0',
  },
  {
    file: 'sparrows',
    eyebrow: 'Mahjong cards by MahjHero',
    title: 'Dottie & the Sparrows',
    line: 'Every card is an episode.',
    art: 'lineup.webp',
    fit: 'contain',
    plate: '#faf2e0',
  },
  {
    file: 'watch',
    eyebrow: 'On YouTube',
    title: 'A Very Merry Mahjong',
    line: 'Six Christmas carols for the mahjong table.',
    art: 'christmas.webp',
    fit: 'contain',
    plate: '#faf2e0',
  },
  {
    file: 'privacy',
    eyebrow: 'MahjHero',
    title: 'Privacy policy',
    line: 'What we collect, why, and the choices you have.',
    art: 'kiki.webp',
    fit: 'contain',
    plate: '#fdf4e1',
  },
  {
    file: 'terms',
    eyebrow: 'MahjHero',
    title: 'Terms of use',
    line: 'The ground rules for using MahjHero.',
    art: 'birdie.webp',
    fit: 'contain',
    plate: '#fef5e4',
  },
];

const dataUrl = (path: string, mime: string) => `data:${mime};base64,${readFileSync(path).toString('base64')}`;
const font = (family: string, file: string) => dataUrl(join(FONTS, family, file), 'font/ttf');
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const FONT_CSS = `
@font-face { font-family: "DM Serif Display"; font-weight: 400; src: url(${font('dm-serif-display', '400Regular/DMSerifDisplay_400Regular.ttf')}); }
@font-face { font-family: "Figtree"; font-weight: 400; src: url(${font('figtree', '400Regular/Figtree_400Regular.ttf')}); }
@font-face { font-family: "Figtree"; font-weight: 700; src: url(${font('figtree', '700Bold/Figtree_700Bold.ttf')}); }
`;

function html(c: Card): string {
  const art = dataUrl(join(IMG, c.art), 'image/webp');
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
${FONT_CSS}
* { box-sizing: border-box; margin: 0; }
html, body { width: 1200px; height: 630px; }
body { background: #faf5ee; color: #2a2321; font-family: "Figtree", sans-serif; display: grid; grid-template-columns: 640px 560px; overflow: hidden; }
.text { padding: 64px 48px 56px 72px; display: flex; flex-direction: column; }
.eyebrow { font-weight: 700; font-size: 24px; letter-spacing: .12em; text-transform: uppercase; color: #2a6a54; }
h1 { font-family: "DM Serif Display", serif; font-weight: 400; font-size: 72px; line-height: 1.04; margin-top: 22px; text-wrap: balance; }
.line { font-size: 30px; line-height: 1.3; color: #6b6259; margin-top: 22px; }
.mark { margin-top: auto; display: flex; align-items: center; gap: 14px; font-family: "DM Serif Display", serif; font-size: 38px; }
.mark span { color: #9e4626; }
.tile { width: 46px; height: 46px; border-radius: 12px; background: #df7a55; display: grid; place-items: center; font-family: "Figtree", sans-serif; font-size: 26px; color: #2a2321; }
.art { position: relative; background: ${c.plate ?? '#f1e8dc'}; border-left: 10px solid #3b876c; }
.art img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: ${c.fit}; ${c.fit === 'contain' ? 'padding: 28px;' : ''} }
</style></head><body>
<div class="text">
  <div class="eyebrow">${esc(c.eyebrow)}</div>
  <h1>${esc(c.title)}</h1>
  <p class="line">${esc(c.line)}</p>
  <div class="mark"><div class="tile">中</div><div>Mahj<span>Hero</span></div></div>
</div>
<div class="art"><img src="${art}" alt=""></div>
</body></html>`;
}

async function main() {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  for (const c of CARDS) {
    await page.setContent(html(c), { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    const families = await page.evaluate(() =>
      [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family),
    );
    if (!families.some((f) => f.includes('DM Serif Display'))) throw new Error(`${c.file}: DM Serif Display did not load`);
    const path = join(OUT, `${c.file}.png`);
    await page.screenshot({ path });
    console.log(`Wrote ${path}`);
  }
  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
