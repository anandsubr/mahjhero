import { StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { colors, shadow } from '../lib/theme';

/**
 * The empty state's three-tile fan (design drift fixes §2.3,
 * docs/design/drift-fixes/club-empty.png): a one-dot tile at -6°, 發 upright
 * in jade, and the terracotta 中 tile at +5° -- the same tile shape and lip
 * treatment as the welcome screen's hero, drawn from theme tokens.
 * Decoration only; the heading under it says what's going on.
 */
export default function TileFan() {
  return (
    <View
      style={styles.fan}
      testID="tile-fan"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden={true}
    >
      <View style={[styles.tile, styles.left]}>
        <View style={styles.dot} />
      </View>
      <View style={[styles.tile, styles.middle]}>
        <Text style={[styles.glyph, styles.green]}>發</Text>
      </View>
      <View style={[styles.tile, styles.accentTile, styles.right]}>
        <Text style={[styles.glyph, styles.onAccent]}>中</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fan: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center' },
  tile: {
    width: 62,
    height: 78,
    borderRadius: 14,
    backgroundColor: colors.neutral[200],
    borderBottomWidth: 6,
    borderBottomColor: colors.neutral[300],
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.sm,
  },
  left: { transform: [{ rotate: '-6deg' }], marginRight: -6, zIndex: 1 },
  middle: { zIndex: 2 },
  right: { transform: [{ rotate: '5deg' }], marginLeft: -6, zIndex: 3 },
  accentTile: { backgroundColor: colors.primary, borderBottomColor: colors.primaryLip },
  dot: { width: 14, height: 14, borderRadius: 7, backgroundColor: colors.primary },
  glyph: { fontSize: 32, lineHeight: 36 },
  green: { color: colors.accent2[700] },
  onAccent: { color: colors.onDark },
});
