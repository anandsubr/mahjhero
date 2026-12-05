import { StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { isTileCode, tileNames, type TileCode } from '../lib/puzzles';
import { colors, shadow, space, type } from '../lib/theme';

/**
 * A puzzle's hand as a row of small tiles (pivot batch 4a). Its own drawing
 * rather than components/MahjongTile.tsx: that tile carries one glyph per
 * suit with no number, and has no crak, flower, soap or joker. The chrome
 * follows MahjongTile's (raised neutral-200 lip, shadow.sm) on a `bg` face
 * with a hairline edge, so it reads on a surface card and on the screen's
 * own bg alike; each tile has
 * a big mark on top (the number, a wind's letter, a dragon's character) and
 * a word under it, so nothing is told by colour alone.
 *
 * Read as one image: the row's accessible name lists the tiles in words
 * ("2 Bam, 2 Bam, Joker, 5 Dot"); the tiles themselves are hidden.
 */

type Face = { mark: string; word: string; color: string };

const SUIT: Record<string, { word: string; color: string }> = {
  B: { word: 'Bam', color: colors.accent2[700] },
  C: { word: 'Crak', color: colors.accent[700] },
  D: { word: 'Dot', color: colors.text },
};

const HONOR: Record<string, Face> = {
  N: { mark: 'N', word: 'Wind', color: colors.text },
  E: { mark: 'E', word: 'Wind', color: colors.text },
  S: { mark: 'S', word: 'Wind', color: colors.text },
  W: { mark: 'W', word: 'Wind', color: colors.text },
  RD: { mark: '中', word: 'Red', color: colors.accent[700] },
  GD: { mark: '發', word: 'Green', color: colors.accent2[700] },
  WD: { mark: '0', word: 'Soap', color: colors.text },
  F: { mark: '花', word: 'Flower', color: colors.accent2[700] },
  J: { mark: 'J', word: 'Joker', color: colors.accent[700] },
};

export function tileFace(code: TileCode): Face {
  if (/^[1-9][BCD]$/.test(code)) {
    const suit = SUIT[code[1]];
    return { mark: code[0], word: suit.word, color: suit.color };
  }
  return HONOR[code] ?? { mark: '?', word: code, color: colors.textMuted };
}

export default function PuzzleTiles({
  tiles,
  testID,
}: {
  tiles: TileCode[];
  testID?: string;
}) {
  const shown = tiles.filter(isTileCode);
  if (shown.length === 0) return null;
  return (
    <View
      style={styles.row}
      testID={testID}
      accessible
      accessibilityRole="image"
      accessibilityLabel={`Tiles: ${tileNames(shown)}`}
    >
      {shown.map((code, i) => {
        const face = tileFace(code);
        return (
          <View
            key={`${code}-${i}`}
            style={styles.tile}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            aria-hidden={true}
          >
            <Text style={[styles.mark, { color: face.color }]}>{face.mark}</Text>
            <Text style={styles.word} numberOfLines={1}>
              {face.word}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space[1],
  },
  tile: {
    minWidth: 46,
    paddingHorizontal: 3,
    paddingTop: space[1],
    paddingBottom: 3,
    borderRadius: 10,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.divider,
    borderBottomWidth: 3,
    borderBottomColor: colors.neutral[200],
    alignItems: 'center',
    ...shadow.sm,
  },
  mark: {
    fontFamily: type.bodyBold,
    fontSize: 22,
    lineHeight: 26,
  },
  word: {
    fontFamily: type.bodySemiBold,
    fontSize: type.size.helper,
    lineHeight: 20,
    color: colors.textMuted,
  },
});
