import { ImageResponse } from '@vercel/og';
import { previewWhen } from '../../lib/night-meta';
import { nightTheme } from '../../lib/themes';
import { fetchPublicNight } from '../_night';
import { loadWideArt } from '../_theme-art';

/**
 * The 1200×630 link-preview image for a Mahj Night: the theme's artwork,
 * the night's name, the date and the area. The same picture as
 * components/night/ThemeArt.tsx, drawn for satori: an illustrated theme's
 * picture beside the words (api/_theme-art.ts; the tiles if it can't be
 * loaded), otherwise the theme's tiles above them. Public fields only --
 * never the address.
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

// @vercel/og is ESM-only and made for the Edge runtime: on Vercel's Node
// runtime this file is loaded as CommonJS and require() of the package
// crashes (ERR_REQUIRE_ESM, seen in production 2026-11-28). Edge bundles it
// as ESM. Everything imported here (lib/night-meta, lib/themes, fetch,
// process.env) works on Edge.
export const config = { runtime: 'edge' };

/** An illustrated theme's picture, beside the words. */
const ART_WIDTH = 700;

export default async function handler(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const token = decodeURIComponent(url.pathname.split('/').filter(Boolean).pop() ?? '');
  const night = await fetchPublicNight(token);
  const theme = nightTheme(night?.theme_id);
  const art = await loadWideArt(theme, url.origin);

  const rawTitle = night?.title ?? 'A Mahj Night';
  const title = rawTitle.length > 60 ? `${rawTitle.slice(0, 57)}…` : rawTitle;
  const when = night ? previewWhen(night.starts_at, night.timezone) : '';
  const sub = [night?.host_first_name ? `Hosted by ${night.host_first_name}` : '', night?.area ?? '']
    .filter(Boolean)
    .join(' · ');

  const mark =
    theme.motif === 'bamboo'
      ? div(
          { gap: 10 },
          div({ width: 13, height: 72, borderRadius: 13, background: theme.mark }),
          div({ width: 13, height: 72, borderRadius: 13, background: theme.mark }),
        )
      : div({ width: 44, height: 44, borderRadius: 44, border: `9px solid ${theme.mark}` });

  const tiles = [0, 1, 2, 3].map((i) =>
    div(
      {
        width: 96,
        height: 130,
        borderRadius: 16,
        background: theme.tile,
        borderBottom: `12px solid ${theme.tileEdge}`,
        alignItems: 'center',
        justifyContent: 'center',
        transform: `rotate(${(i - 1.5) * 6}deg) translateY(${Math.abs(i - 1.5) * 10}px)`,
      },
      mark,
    ),
  );

  const words = (titleSize: number) =>
    div(
      { flexDirection: 'column', gap: 12 },
      div({ fontSize: titleSize, fontWeight: 700, lineHeight: 1.05 }, title),
      when ? div({ fontSize: 38 }, when) : null,
      sub ? div({ fontSize: 30, opacity: 0.85 }, sub) : null,
      div({ fontSize: 26, opacity: 0.75, marginTop: 8 }, 'MahjHero · RSVP inside'),
    );

  const tree = art
    ? // The words on the left, centred; the picture on the right at its own
      // aspect, bottom aligned so the characters stand on the edge.
      div(
        {
          width: '100%',
          height: '100%',
          background: theme.bg,
          color: theme.ink,
          alignItems: 'flex-end',
          justifyContent: 'space-between',
        },
        div(
          { flex: 1, height: '100%', padding: '56px 0 56px 64px', alignItems: 'center' },
          words(54),
        ),
        {
          type: 'img',
          props: {
            src: art,
            width: ART_WIDTH,
            height: Math.round((ART_WIDTH * theme.art!.wide.height) / theme.art!.wide.width),
            style: { objectFit: 'contain' },
          },
        },
      )
    : div(
        {
          width: '100%',
          height: '100%',
          flexDirection: 'column',
          justifyContent: 'space-between',
          background: theme.bg,
          color: theme.ink,
          padding: '56px 72px',
        },
        { type: 'div', props: { style: { display: 'flex', gap: 22 }, children: tiles } },
        words(68),
      );

  return new ImageResponse(tree as never, {
    width: 1200,
    height: 630,
    headers: {
      'Cache-Control': 'public, max-age=300, s-maxage=3600',
      'X-Robots-Tag': 'noindex',
    },
  });
}
