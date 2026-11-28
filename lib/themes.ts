import { colors } from './theme';

/**
 * Themes (pivot batch 2, artwork in batch 4a). A theme is artwork, a
 * palette and a type style. It dresses the art spots only -- a Mahj
 * Night's page art, its link preview and recap image, a group's header
 * band and the email header -- never the app's own buttons or text, which
 * stay Linen & Jade.
 *
 * `clubs.theme_id` stores the id, for Mahj Nights and groups alike.
 *
 * The artwork is drawn from these values by components/night/ThemeArt.tsx
 * and components/hub/ThemeBand.tsx in the app and by api/og/[token].ts and
 * api/recap/[token].ts for the images, so they always match. This file is
 * imported by the Edge functions too, so it holds no `require()`d images:
 * the app's bundled copies are mapped in components/night/themeImages.ts.
 * supabase/functions/_shared/email-shell.ts carries a copy of the email
 * values (Deno can't import this); lib/email-theme.test.ts keeps it equal.
 */
export type NightTheme = {
  id: string;
  name: string;
  /**
   * For paid packs later. Every theme is free today; nothing reads this
   * yet except the pickers, which only list free ones.
   */
  isPremium: boolean;
  /** Background of the artwork. */
  bg: string;
  /**
   * Whether `bg` is light (Dottie's cream paper) or dark (Jade, Peony):
   * what draws on top of it -- a recap's photo frames and winner numbers
   * -- picks its colours from this.
   */
  tone: 'light' | 'dark';
  /** Text on the background. */
  ink: string;
  /** Tile face and edge (the tile motif). */
  tile: string;
  tileEdge: string;
  /** The mark on each tile. */
  mark: string;
  motif: 'dots' | 'bamboo';
  /**
   * Small decorative colours drawn from the art (the polka dots on a
   * group's header band). Empty means the band uses `mark`.
   */
  accents: readonly string[];
  /**
   * Headings over the art. DM Serif Display (lib/theme `type.heading`) for
   * every theme today; a pack may bring its own later.
   */
  headingFont: 'dmSerif';
  /**
   * Illustrated artwork, when the theme has it. Paths are served from the
   * web app's origin (public/ is copied into the web export), so the Edge
   * image functions and emails can fetch them by absolute URL. Without
   * `art`, the theme's artwork is its tile motif.
   */
  art?: {
    /** The wide picture (night page, link preview, recap), JPEG. */
    wide: { path: string; width: number; height: number };
    /** A small picture for the email header, PNG. */
    badge: { path: string; width: number; height: number };
  };
};

/**
 * Dottie & the Sparrows: the palette is taken from the illustrations --
 * their cream paper, Dottie's polka-dot blue, Kiki's red and Bea's garden
 * green. Art-only colours, which is why they live here and not in
 * lib/theme.ts.
 */
const DOTTIE = {
  cream: '#f9f2e0',
  ink: '#2e2420',
  paper: '#fffdf8',
  blue: '#1d4f91',
  red: '#b8261c',
  green: '#1e6b35',
} as const;

export const ALL_THEMES: readonly NightTheme[] = [
  {
    id: 'dottie',
    name: 'Dottie & the Sparrows',
    isPremium: false,
    bg: DOTTIE.cream,
    tone: 'light',
    ink: DOTTIE.ink,
    tile: DOTTIE.paper,
    tileEdge: DOTTIE.blue,
    mark: DOTTIE.red,
    motif: 'dots',
    accents: [DOTTIE.blue, DOTTIE.red, DOTTIE.green],
    headingFont: 'dmSerif',
    art: {
      wide: { path: '/themes/dottie/lineup.jpg', width: 1200, height: 669 },
      badge: { path: '/themes/dottie/dottie.png', width: 192, height: 174 },
    },
  },
  {
    id: 'jade',
    name: 'Jade Garden',
    isPremium: false,
    bg: colors.accent2[800],
    tone: 'dark',
    ink: colors.neutral[100],
    tile: colors.neutral[100],
    tileEdge: colors.accent2[400],
    mark: colors.accent2[600],
    motif: 'bamboo',
    accents: [],
    headingFont: 'dmSerif',
  },
  {
    // No longer offered in the pickers (batch 4a), but nights that chose
    // it keep it.
    id: 'peony',
    name: 'Peony',
    isPremium: false,
    bg: colors.accent[700],
    tone: 'dark',
    ink: colors.neutral[100],
    tile: colors.neutral[100],
    tileEdge: colors.accent[300],
    mark: colors.accent[600],
    motif: 'dots',
    accents: [],
    headingFont: 'dmSerif',
  },
];

const PICKER_IDS = ['dottie', 'jade'];

/** The themes a host can choose, in order: the free ones still offered. */
export const PICKER_THEMES: readonly NightTheme[] = PICKER_IDS.map(
  (id) => ALL_THEMES.find((t) => t.id === id)!,
).filter((t) => !t.isPremium);

/** Preselected in the night create picker: the first one listed. */
export const DEFAULT_THEME_ID = PICKER_THEMES[0].id;

/**
 * What a night with no (or an unknown) theme draws: Jade Garden, as it has
 * since batch 2, so older nights look the same.
 */
export const FALLBACK_THEME_ID = 'jade';

export function findTheme(id: string | null | undefined): NightTheme | null {
  return ALL_THEMES.find((t) => t.id === id) ?? null;
}

export function nightTheme(id: string | null | undefined): NightTheme {
  return findTheme(id) ?? findTheme(FALLBACK_THEME_ID)!;
}

/** Absolute URL of a theme picture on the web app, e.g. for satori or email. */
export function themeArtUrl(origin: string, path: string): string {
  return `${origin.replace(/\/+$/, '')}${path}`;
}
