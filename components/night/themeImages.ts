import type { ImageSourcePropType } from 'react-native';

/**
 * The app's bundled copies of each theme's artwork (lib/themes.ts keeps no
 * `require()`s, because the Edge image functions import it). WebP: Metro
 * bundles it, and iOS, Android and the web all draw it. The OG/recap/email
 * copies under public/themes/ are JPEG/PNG for satori and mail clients.
 *
 * `wide`: the lineup, for the night page and the picker.
 * `characters`: single characters for small spots (a group's header band),
 * each a full-length portrait; the band shows their heads and shoulders.
 */
export type ThemeImages = {
  wide: { source: ImageSourcePropType; aspect: number };
  characters: { source: ImageSourcePropType; aspect: number; label: string }[];
};

const IMAGES: Record<string, ThemeImages> = {
  dottie: {
    wide: { source: require('../../assets/themes/dottie/lineup.webp'), aspect: 1600 / 893 },
    characters: [
      // Left to right as in the lineup.
      { source: require('../../assets/themes/dottie/bea.webp'), aspect: 282 / 760, label: 'Bea' },
      { source: require('../../assets/themes/dottie/dottie.webp'), aspect: 363 / 760, label: 'Dottie' },
      { source: require('../../assets/themes/dottie/kiki.webp'), aspect: 280 / 760, label: 'Kiki' },
      { source: require('../../assets/themes/dottie/birdie.webp'), aspect: 392 / 760, label: 'Birdie' },
    ],
  },
};

export function themeImages(themeId: string): ThemeImages | null {
  return IMAGES[themeId] ?? null;
}
