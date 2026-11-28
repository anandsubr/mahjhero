/**
 * A theme's email header (pivot batch 4a): a colour band, a thin stripe
 * and, for an illustrated theme, a small picture hosted on the web app
 * (public/themes/..., served from PUBLIC_APP_URL).
 *
 * Copied from lib/themes.ts, which Deno can't import: `band` is the
 * theme's `bg`, `stripe` its `tileEdge`, and the picture its `art.badge`.
 * lib/email-theme.test.ts fails if the two drift.
 */
export type EmailTheme = {
  id: string;
  name: string;
  band: string;
  stripe: string;
  image: { url: string; width: number; height: number } | null;
};

type Entry = Omit<EmailTheme, 'image'> & {
  image: { path: string; width: number; height: number } | null;
};

export const EMAIL_THEMES: readonly Entry[] = [
  {
    id: 'dottie',
    name: 'Dottie & the Sparrows',
    band: '#f9f2e0',
    stripe: '#1d4f91',
    image: { path: '/themes/dottie/dottie.png', width: 192, height: 174 },
  },
  { id: 'jade', name: 'Jade Garden', band: '#1d4d3d', stripe: '#7fc2a8', image: null },
  { id: 'peony', name: 'Peony', band: '#9e4626', stripe: '#ffc3ad', image: null },
];

/**
 * The header for a theme id, or null for no theme (or one this copy
 * doesn't know): then the email looks as it always has.
 */
export function emailTheme(themeId: string | null | undefined, appUrl: string): EmailTheme | null {
  const entry = EMAIL_THEMES.find((t) => t.id === themeId);
  if (!entry) return null;
  const origin = appUrl.replace(/\/+$/, '');
  return {
    ...entry,
    image: entry.image ? { ...entry.image, url: `${origin}${entry.image.path}` } : null,
  };
}
