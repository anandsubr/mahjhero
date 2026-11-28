import { Image, StyleSheet, View } from 'react-native';
import ThemeArt from '../night/ThemeArt';
import { themeImages } from '../night/themeImages';
import type { NightTheme } from '../../lib/themes';
import { radius } from '../../lib/theme';

export const BAND_HEIGHT = 64;

/**
 * Where a portrait is cut: the band shows the top `SHOWN` of each
 * full-length character, i.e. head and shoulders.
 */
const SHOWN = 0.45;

/**
 * Polka dots scattered over the band's free side: [left %, top %, size].
 * Fixed, so the band looks the same on every visit.
 */
const DOTS: readonly [number, number, number][] = [
  [4, 18, 10], [11, 58, 8], [17, 24, 6], [24, 64, 10], [30, 20, 8], [37, 52, 6], [44, 28, 9],
];

/**
 * A group's theme, as a slim art band in its header (pivot batch 4a).
 * Illustrated themes show their characters' heads and shoulders on the
 * theme's paper with a scatter of polka dots in the art's colours; a tile
 * theme (Jade Garden) shows its tiles. Decoration only: hidden from screen
 * readers, and it never changes the header's own colours.
 */
export default function ThemeBand({ theme }: { theme: NightTheme }) {
  const images = themeImages(theme.id);
  if (!images) {
    return <ThemeArt theme={theme} height={BAND_HEIGHT} style={styles.band} />;
  }
  const dotColors = theme.accents.length > 0 ? theme.accents : [theme.mark];
  const imageHeight = BAND_HEIGHT / SHOWN;
  return (
    <View
      style={[styles.band, { backgroundColor: theme.bg }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID={`theme-band-${theme.id}`}
    >
      {DOTS.map(([left, top, size], i) => (
        <View
          key={i}
          style={[
            styles.dot,
            {
              left: `${left}%`,
              top: `${top}%`,
              width: size,
              height: size,
              backgroundColor: dotColors[i % dotColors.length],
            },
          ]}
        />
      ))}
      <View style={styles.people}>
        {images.characters.map((c) => {
          const width = Math.round(imageHeight * c.aspect);
          return (
            <View key={c.label} style={[styles.portrait, { width }]}>
              <Image source={c.source} resizeMode="cover" style={{ width, height: imageHeight }} />
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  band: {
    height: BAND_HEIGHT,
    borderRadius: radius.md,
    overflow: 'hidden',
  },
  dot: { position: 'absolute', borderRadius: radius.pill, opacity: 0.85 },
  people: {
    position: 'absolute',
    right: 8,
    top: 4,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  portrait: { height: BAND_HEIGHT - 4, overflow: 'hidden' },
});
