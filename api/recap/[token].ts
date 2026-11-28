import { ImageResponse } from '@vercel/og';
import { previewWhen } from '../../lib/night-meta';
import { nightTheme } from '../../lib/themes';
import { fetchRecap, type NightRecap } from '../_recap';
import { loadWideArt } from '../_theme-art';

/**
 * The 1080×1920 (story-sized) recap image for a Mahj Night: the theme's
 * artwork (an illustrated theme's picture, api/_theme-art.ts, else its
 * tiles), the night's name and date, the host, the night's top winners and
 * up to three photos. Drawn like api/og/[token].ts, from the same theme.
 *
 * Only for people who were at the night: the caller's `r` (RSVP secret) or
 * `k` (recap key) is forwarded to the night-recap edge function, which
 * returns null for anyone else -- then this is a plain 404. Photos come
 * back as ~10-minute signed URLs and are fetched by satori while drawing;
 * they never appear in a public URL. Per viewer, so never cached.
 *
 * Plain element objects rather than JSX, so this function needs no JSX
 * transform from whatever compiles api/.
 */
type El = { type: string; key?: string; props: Record<string, unknown> };

function div(style: Record<string, unknown>, ...children: (El | string | null)[]): El {
  const kids = children.filter((c) => c !== null);
  return {
    type: 'div',
    props: { style: { display: 'flex', ...style }, children: kids.length === 1 ? kids[0] : kids },
  };
}

function img(src: string, width: number, height: number, style: Record<string, unknown>): El {
  return { type: 'img', props: { src, width, height, style: { objectFit: 'cover', ...style } } };
}

const PRIVATE_HEADERS = {
  'Cache-Control': 'private, no-store',
  'X-Robots-Tag': 'noindex',
};

// Edge runtime: @vercel/og is ESM-only; see the comment in api/og/[token].ts.
export const config = { runtime: 'edge' };

const WIDTH = 1080;
const HEIGHT = 1920;
const PAD = 80;
const INNER = WIDTH - PAD * 2;

export default async function handler(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const token = decodeURIComponent(url.pathname.split('/').filter(Boolean).pop() ?? '');
  const recap = await fetchRecap(token, {
    secret: url.searchParams.get('r'),
    key: url.searchParams.get('k'),
  });
  if (!recap) {
    return new Response('Not found', {
      status: 404,
      headers: { ...PRIVATE_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }
  const art = await loadWideArt(nightTheme(recap.theme_id), url.origin);
  return new ImageResponse(recapTree(recap, art) as never, {
    width: WIDTH,
    height: HEIGHT,
    headers: PRIVATE_HEADERS,
  });
}

function recapTree(recap: NightRecap, art: string | null): El {
  const theme = nightTheme(recap.theme_id);
  const title = recap.title.length > 48 ? `${recap.title.slice(0, 45)}…` : recap.title;
  const when = recap.starts_at ? previewWhen(recap.starts_at, recap.timezone) : '';
  const host = recap.host_first_name ? `Hosted by ${recap.host_first_name}` : '';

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

  // The picture fitted whole on the theme's paper. With photos it takes
  // the tiles' room (152 + 36), so the page fits as it did with tiles.
  const artBlock = art
    ? div(
        { justifyContent: 'center', marginBottom: 24 },
        img(art, INNER, recap.photos.length > 0 ? 170 : 480, { objectFit: 'contain' }),
      )
    : { type: 'div', props: { style: { display: 'flex', gap: 26, marginBottom: 36 }, children: tiles } };

  const heading = div(
    { flexDirection: 'column', gap: 18 },
    artBlock,
    div({ fontSize: 104, fontWeight: 700, lineHeight: 1.05 }, title),
    when ? div({ fontSize: 48 }, when) : null,
    host ? div({ fontSize: 42, opacity: 0.85 }, host) : null,
    recap.group_name ? div({ fontSize: 36, opacity: 0.75 }, recap.group_name) : null,
  );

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
    heading,
    // On light paper the frames and numbers take the theme's strong colour;
    // on a dark ground, the tile's light face.
    photoBlock(recap.photos, theme.tone === 'light' ? theme.tileEdge : theme.tile),
    theme.tone === 'light'
      ? winnersBlock(recap, theme.tileEdge, theme.tile)
      : winnersBlock(recap, theme.tile, theme.bg),
    div({ fontSize: 40, fontWeight: 700, opacity: 0.85, justifyContent: 'center' }, 'MahjHero'),
  );
}

/** One photo wide, two side by side, or one wide over two. */
function photoBlock(photos: string[], frame: string): El | null {
  if (photos.length === 0) return null;
  const border = { borderRadius: 32, border: `8px solid ${frame}` };
  if (photos.length === 1) return div({}, img(photos[0], INNER, 640, border));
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

function winnersBlock(recap: NightRecap, chip: string, chipInk: string): El | null {
  if (recap.winners.length === 0) return null;
  const rows = recap.winners.map((w, i) =>
    div(
      { alignItems: 'center', gap: 28 },
      div(
        {
          width: 72,
          height: 72,
          borderRadius: 72,
          background: chip,
          color: chipInk,
          fontSize: 40,
          fontWeight: 700,
          alignItems: 'center',
          justifyContent: 'center',
        },
        String(i + 1),
      ),
      div({ fontSize: 48, fontWeight: 700 }, w.name),
      div(
        { fontSize: 38, opacity: 0.85 },
        [`${w.wins} ${w.wins === 1 ? 'win' : 'wins'}`, w.points > 0 ? `${w.points} pts` : '']
          .filter(Boolean)
          .join(' · '),
      ),
    ),
  );
  return div(
    { flexDirection: 'column', gap: 22 },
    div({ fontSize: 36, opacity: 0.75 }, 'Top of the table'),
    ...rows,
  );
}
