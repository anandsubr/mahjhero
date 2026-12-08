import type { NightTheme } from '../lib/themes';

/**
 * The drawing pieces the story-sized recap images share: the Mahj Night's
 * (api/recap/[token].ts), a group game's (api/recap/game/[eventId].ts) and
 * a group's season or year (api/recap/season/[id].ts). Both are drawn for satori at 1080×1920 on
 * the theme's paper, with its artwork (or tiles) on top and MahjHero at the
 * foot. Underscore-prefixed, so Vercel bundles it but never serves it.
 *
 * Plain element objects rather than JSX, so this needs no JSX transform
 * from whatever compiles api/.
 */
export type El = { type: string; key?: string; props: Record<string, unknown> };

export function div(style: Record<string, unknown>, ...children: (El | string | null)[]): El {
  const kids = children.filter((c) => c !== null);
  return {
    type: 'div',
    props: { style: { display: 'flex', ...style }, children: kids.length === 1 ? kids[0] : kids },
  };
}

export function img(src: string, width: number, height: number, style: Record<string, unknown>): El {
  return { type: 'img', props: { src, width, height, style: { objectFit: 'cover', ...style } } };
}

/** Per viewer, so never cached and never indexed. */
export const PRIVATE_HEADERS = {
  'Cache-Control': 'private, no-store',
  'X-Robots-Tag': 'noindex',
};

export const WIDTH = 1080;
export const HEIGHT = 1920;
export const PAD = 80;
export const INNER = WIDTH - PAD * 2;

export function notFound(): Response {
  return new Response('Not found', {
    status: 404,
    headers: { ...PRIVATE_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' },
  });
}

/**
 * The theme's picture fitted whole on its paper, `artHeight` tall; without
 * one, the theme's four tiles.
 */
export function artBlock(theme: NightTheme, art: string | null, artHeight: number): El {
  const mark =
    theme.motif === 'bamboo'
      ? div(
          { gap: 12 },
          div({ width: 15, height: 84, borderRadius: 15, background: theme.mark }),
          div({ width: 15, height: 84, borderRadius: 15, background: theme.mark }),
        )
      : div({ width: 52, height: 52, borderRadius: 52, border: `10px solid ${theme.mark}` });

  const tiles = [0, 1, 2, 3].map((i) =>
    div(
      {
        width: 112,
        height: 152,
        borderRadius: 18,
        background: theme.tile,
        borderBottom: `14px solid ${theme.tileEdge}`,
        alignItems: 'center',
        justifyContent: 'center',
        transform: `rotate(${(i - 1.5) * 6}deg) translateY(${Math.abs(i - 1.5) * 12}px)`,
      },
      mark,
    ),
  );

  return art
    ? div({ justifyContent: 'center', marginBottom: 24 }, img(art, INNER, artHeight, { objectFit: 'contain' }))
    : { type: 'div', props: { style: { display: 'flex', gap: 26, marginBottom: 36 }, children: tiles } };
}

/** The whole page: the theme's paper and ink, blocks spread top to bottom. */
export function page(theme: NightTheme, ...blocks: (El | null)[]): El {
  return div(
    {
      width: '100%',
      height: '100%',
      flexDirection: 'column',
      justifyContent: 'space-between',
      background: theme.bg,
      color: theme.ink,
      padding: `${PAD + 40}px ${PAD}px ${PAD}px`,
    },
    ...blocks,
  );
}

/** "MahjHero" at the foot of the page. */
export function footer(): El {
  return div({ fontSize: 40, fontWeight: 700, opacity: 0.85, justifyContent: 'center' }, 'MahjHero');
}

/** On light paper frames take the theme's strong colour; on a dark ground, the tile's light face. */
export function frameColor(theme: NightTheme): string {
  return theme.tone === 'light' ? theme.tileEdge : theme.tile;
}

/** One photo wide, two side by side, or one wide over two. */
export function photoBlock(photos: string[], frame: string, singleHeight = 640): El | null {
  if (photos.length === 0) return null;
  const border = { borderRadius: 32, border: `8px solid ${frame}` };
  if (photos.length === 1) return div({}, img(photos[0], INNER, singleHeight, border));
  if (photos.length === 2) {
    const w = (INNER - 24) / 2;
    return div({ gap: 24 }, img(photos[0], w, 600, border), img(photos[1], w, 600, border));
  }
  const w = (INNER - 24) / 2;
  return div(
    { flexDirection: 'column', gap: 24 },
    img(photos[0], INNER, 400, border),
    div({ gap: 24 }, img(photos[1], w, 300, border), img(photos[2], w, 300, border)),
  );
}

/**
 * Up to four photos in rows of two, `cellHeight` tall; a lone photo in the
 * last row spans the width. Only the photos that exist are laid out; none
 * draws nothing.
 */
export function photoGrid(photos: string[], frame: string, cellHeight = 380): El | null {
  const list = photos.slice(0, 4);
  if (list.length === 0) return null;
  const border = { borderRadius: 32, border: `8px solid ${frame}` };
  const w = (INNER - 24) / 2;
  const rows: El[] = [];
  for (let i = 0; i < list.length; i += 2) {
    const pair = list.slice(i, i + 2);
    rows.push(
      pair.length === 2
        ? div({ gap: 24 }, img(pair[0], w, cellHeight, border), img(pair[1], w, cellHeight, border))
        : div({}, img(pair[0], INNER, cellHeight, border)),
    );
  }
  return div({ flexDirection: 'column', gap: 24 }, ...rows);
}
