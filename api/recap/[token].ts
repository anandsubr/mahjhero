import { ImageResponse } from '@vercel/og';
import { previewWhen } from '../../lib/night-meta';
import { nightTheme } from '../../lib/themes';
import { fetchRecap, type NightRecap } from '../_recap';
import {
  artBlock,
  div,
  footer,
  frameColor,
  HEIGHT,
  notFound,
  page,
  photoBlock,
  PRIVATE_HEADERS,
  WIDTH,
  type El,
} from '../_recap-tree';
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
 * Plain element objects rather than JSX (api/_recap-tree.ts), so this
 * function needs no JSX transform from whatever compiles api/.
 */

// Edge runtime: @vercel/og is ESM-only; see the comment in api/og/[token].ts.
export const config = { runtime: 'edge' };

export default async function handler(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const token = decodeURIComponent(url.pathname.split('/').filter(Boolean).pop() ?? '');
  const recap = await fetchRecap(token, {
    secret: url.searchParams.get('r'),
    key: url.searchParams.get('k'),
  });
  if (!recap) return notFound();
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

  // The picture fitted whole on the theme's paper. With photos it takes
  // the tiles' room (152 + 36), so the page fits as it did with tiles.
  const top = artBlock(theme, art, recap.photos.length > 0 ? 170 : 480);

  const heading = div(
    { flexDirection: 'column', gap: 18 },
    top,
    div({ fontSize: 104, fontWeight: 700, lineHeight: 1.05 }, title),
    when ? div({ fontSize: 48 }, when) : null,
    host ? div({ fontSize: 42, opacity: 0.85 }, host) : null,
    recap.group_name ? div({ fontSize: 36, opacity: 0.75 }, recap.group_name) : null,
  );

  return page(
    theme,
    heading,
    // On light paper the frames and numbers take the theme's strong colour;
    // on a dark ground, the tile's light face.
    photoBlock(recap.photos, frameColor(theme)),
    theme.tone === 'light'
      ? winnersBlock(recap, theme.tileEdge, theme.tile)
      : winnersBlock(recap, theme.tile, theme.bg),
    footer(),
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
