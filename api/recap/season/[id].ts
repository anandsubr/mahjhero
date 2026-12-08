import { ImageResponse } from '@vercel/og';
import { seasonHeading, seasonStatLines } from '../../../lib/season-recap-lines';
import { nightTheme } from '../../../lib/themes';
import { fetchSeasonRecap, type SeasonRecap } from '../../_recap';
import {
  artBlock,
  div,
  footer,
  frameColor,
  HEIGHT,
  notFound,
  page,
  photoGrid,
  PRIVATE_HEADERS,
  WIDTH,
  type El,
} from '../../_recap-tree';
import { loadWideArt } from '../../_theme-art';

/**
 * The 1080×1920 (story-sized) recap image for a group's season or year
 * (batch 4c-2), drawn like the game recap's (api/recap/game/[eventId].ts)
 * from the group's theme: the theme's artwork, "<Label> recap" (or "Your
 * year of mahj" and its subline), the group's name, the stat lines (the
 * same copy as the in-app card, from lib/season-recap-lines), up to four
 * group photos in a 2×2 grid and MahjHero at the foot.
 *
 * Only for the group's members: the caller's `k` (a key for this one
 * snapshot, from the night-recap function's `season_key` action) is
 * forwarded to the night-recap edge function, which returns null for anyone
 * else -- then this is a plain 404. Photos come back as ~10-minute signed
 * URLs and are fetched by satori while drawing. Per viewer, so never
 * cached.
 */

// Edge runtime: @vercel/og is ESM-only; see the comment in api/og/[token].ts.
export const config = { runtime: 'edge' };

export default async function handler(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const id = decodeURIComponent(url.pathname.split('/').filter(Boolean).pop() ?? '');
  const key = url.searchParams.get('k');
  const recap = key ? await fetchSeasonRecap(id, key) : null;
  if (!recap) return notFound();
  const art = await loadWideArt(nightTheme(recap.theme_id), url.origin);
  return new ImageResponse(seasonRecapTree(recap, art) as never, {
    width: WIDTH,
    height: HEIGHT,
    headers: PRIVATE_HEADERS,
  });
}

export function seasonRecapTree(recap: SeasonRecap, art: string | null): El {
  const theme = nightTheme(recap.theme_id);
  const { title, subline } = seasonHeading(recap.kind, recap.label);
  const name = recap.group_name.length > 40 ? `${recap.group_name.slice(0, 37)}…` : recap.group_name;
  const hasPhotos = recap.photos.length > 0;

  const heading = div(
    { flexDirection: 'column', gap: 18 },
    artBlock(theme, art, hasPhotos ? 170 : 420),
    div({ fontSize: 96, fontWeight: 700, lineHeight: 1.05 }, title),
    subline ? div({ fontSize: 48 }, subline) : null,
    name ? div({ fontSize: 48, opacity: 0.85 }, name) : null,
  );

  const lines = seasonStatLines({
    games: recap.stats.games,
    winners: recap.stats.winners,
    newMembers: recap.stats.new_members,
    mostHosted: recap.stats.most_hosted,
  });
  const stats = div(
    { flexDirection: 'column', gap: 16 },
    ...lines.map((l) => div({ fontSize: 46, fontWeight: 700 }, l)),
  );

  return page(
    theme,
    heading,
    stats,
    // Shorter cells when two rows of photos need the room.
    photoGrid(recap.photos, frameColor(theme), recap.photos.length > 2 ? 360 : 480),
    footer(),
  );
}
