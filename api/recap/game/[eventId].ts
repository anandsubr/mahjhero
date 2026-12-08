import { ImageResponse } from '@vercel/og';
import { previewWhen } from '../../../lib/night-meta';
import { nightTheme } from '../../../lib/themes';
import { fetchGameRecap, type GameRecap } from '../../_recap';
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
} from '../../_recap-tree';
import { loadWideArt } from '../../_theme-art';

/**
 * The 1080×1920 (story-sized) recap image for a regular group game (batch
 * 4c-1), drawn like the Mahj Night's (api/recap/[token].ts) from the
 * group's theme: the theme's artwork, the group's name and the date, the
 * first three milestone lines, one photo, who won ("<Name> · N wins" --
 * wins only, no rank or points), the next game and MahjHero at the foot.
 *
 * Only for the people who may see the recap: the caller's `k` (a key for
 * this one game, from the night-recap function's `game_key` action) is
 * forwarded to the night-recap edge function, which returns null for
 * anyone else -- then this is a plain 404. The photo comes back as a
 * ~10-minute signed URL and is fetched by satori while drawing. Per viewer,
 * so never cached.
 */

// Edge runtime: @vercel/og is ESM-only; see the comment in api/og/[token].ts.
export const config = { runtime: 'edge' };

export default async function handler(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const eventId = decodeURIComponent(url.pathname.split('/').filter(Boolean).pop() ?? '');
  const key = url.searchParams.get('k');
  const recap = key ? await fetchGameRecap(eventId, key) : null;
  if (!recap) return notFound();
  const art = await loadWideArt(nightTheme(recap.theme_id), url.origin);
  return new ImageResponse(gameRecapTree(recap, art) as never, {
    width: WIDTH,
    height: HEIGHT,
    headers: PRIVATE_HEADERS,
  });
}

/** "<Name> · 1 win" / "<Name> · N wins". */
export function winLine(name: string, wins: number): string {
  return `${name} · ${wins} ${wins === 1 ? 'win' : 'wins'}`;
}

/** "Next: <date> at <Name>'s", or "Next: <date>" with no host yet. */
export function nextLine(next: NonNullable<GameRecap['next_game']>, timezone: string): string {
  const when = previewWhen(next.starts_at, timezone);
  return next.host_name ? `Next: ${when} at ${next.host_name}'s` : `Next: ${when}`;
}

export function gameRecapTree(recap: GameRecap, art: string | null): El {
  const theme = nightTheme(recap.theme_id);
  const name = recap.group_name.length > 40 ? `${recap.group_name.slice(0, 37)}…` : recap.group_name;
  const when = recap.starts_at ? previewWhen(recap.starts_at, recap.timezone) : '';
  const hasPhoto = recap.photos.length > 0;

  const heading = div(
    { flexDirection: 'column', gap: 18 },
    artBlock(theme, art, hasPhoto ? 170 : 420),
    name ? div({ fontSize: 96, fontWeight: 700, lineHeight: 1.05 }, name) : null,
    when ? div({ fontSize: 48 }, when) : null,
  );

  const milestones =
    recap.milestones.length > 0
      ? div(
          { flexDirection: 'column', gap: 14 },
          ...recap.milestones.map((m) => div({ fontSize: 40, lineHeight: 1.2 }, m)),
        )
      : null;

  const winners =
    recap.winners.length > 0
      ? div(
          { flexDirection: 'column', gap: 16 },
          ...recap.winners.map((w) => div({ fontSize: 46, fontWeight: 700 }, winLine(w.name, w.wins))),
        )
      : null;

  const next = recap.next_game
    ? div({ fontSize: 40, opacity: 0.85 }, nextLine(recap.next_game, recap.timezone))
    : null;

  return page(
    theme,
    heading,
    milestones,
    // A shorter photo when the milestone lines need the room.
    photoBlock(recap.photos.slice(0, 1), frameColor(theme), recap.milestones.length > 2 ? 440 : 560),
    winners,
    next,
    footer(),
  );
}
