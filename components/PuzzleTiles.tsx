import { useState } from 'react';
import { Pressable, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { Text } from './Text';
import { isTileCode, tileName, tileNames, type TileCode } from '../lib/puzzles';
import { colors, shadow, type } from '../lib/theme';

/**
 * A puzzle's hand as a row of tiles (pivot batch 4a). Its own drawing
 * rather than components/MahjongTile.tsx: that tile carries one glyph per
 * suit with no number, and has no crak, flower, soap or joker. The chrome
 * follows MahjongTile's (neutral-200 lip, shadow.sm) on a neutral-100 face;
 * each tile has a big mark on top (the number, a wind's letter, a dragon's
 * character) and a word under it, so nothing is told by colour alone.
 *
 * The tiles share the row's width equally, up to MAX_PER_ROW a row; when
 * the row is too narrow for that many at MIN_TILE_WIDTH they wrap onto
 * more rows instead of shrinking past legibility, balanced (7 tiles go
 * 4 + 3, not 6 + 1). A short last row keeps
 * the same column widths.
 *
 * Two modes:
 * - Shown (no `onPressTile`): read as one image whose accessible name lists
 *   the tiles in words ("Tiles: 2 Bam, 2 Bam, Joker, 5 Dot").
 * - Answerable (`onPressTile`, the warm-up and the admin form): every tile
 *   is a button named for its tile ("2 Bam", plus any `note`), and `ring`
 *   can circle tiles: ink for a pick, jade for the right answer, accent-700
 *   for a wrong pick. The ring always comes with words elsewhere (the
 *   note, the card's answer line), never colour alone.
 */

type Face = { mark: string; word: string; color: string };

export type TileRing = 'ink' | 'right' | 'wrong' | null;

const SUIT: Record<string, { word: string; color: string }> = {
  B: { word: 'Bam', color: colors.accent2[700] },
  C: { word: 'Crak', color: colors.accent[700] },
  D: { word: 'Dot', color: colors.accent[700] },
};

const HONOR: Record<string, Face> = {
  N: { mark: 'N', word: 'Wind', color: colors.text },
  E: { mark: 'E', word: 'Wind', color: colors.text },
  S: { mark: 'S', word: 'Wind', color: colors.text },
  W: { mark: 'W', word: 'Wind', color: colors.text },
  RD: { mark: '中', word: 'Red', color: colors.text },
  GD: { mark: '發', word: 'Green', color: colors.text },
  WD: { mark: '0', word: 'Soap', color: colors.text },
  F: { mark: '花', word: 'Flower', color: colors.text },
  J: { mark: 'J', word: 'Joker', color: colors.accent[700] },
};

export function tileFace(code: TileCode): Face {
  if (/^[1-9][BCD]$/.test(code)) {
    const suit = SUIT[code[1]];
    return { mark: code[0], word: suit.word, color: suit.color };
  }
  return HONOR[code] ?? { mark: '?', word: code, color: colors.textMuted };
}

const MAX_PER_ROW = 7;
const MIN_TILE_WIDTH = 44;
const GAP = 6;

const RING_COLOR: Record<Exclude<TileRing, null>, string> = {
  ink: colors.text,
  right: colors.accent2[600],
  wrong: colors.accent[700],
};

function chunk<T>(items: T[], size: number): T[][] {
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += size) rows.push(items.slice(i, i + size));
  return rows;
}

export default function PuzzleTiles({
  tiles,
  testID,
  onPressTile,
  ring,
  note,
  disabled,
}: {
  tiles: TileCode[];
  testID?: string;
  /** Makes each tile a button; gets the tile's index in `tiles`. */
  onPressTile?: (index: number) => void;
  /** The ring around a tile, by index. */
  ring?: (index: number) => TileRing;
  /** Words added to a tile's accessible name ("Your pick"), by index. */
  note?: (index: number) => string | null;
  disabled?: boolean;
}) {
  const [width, setWidth] = useState<number | null>(null);
  const shown = tiles.map((code, index) => ({ code, index })).filter((t) => isTileCode(t.code));
  if (shown.length === 0) return null;

  // Columns: as many as fit at the minimum width, at most MAX_PER_ROW.
  // Until the row is measured (and in tests), assume they all fit.
  const fit = width === null ? MAX_PER_ROW : Math.floor((width + GAP) / (MIN_TILE_WIDTH + GAP));
  const most = Math.max(1, Math.min(MAX_PER_ROW, fit, shown.length));
  // Balance the rows when they wrap: 7 tiles that fit 6 to a row go 4 + 3,
  // never 6 + 1 with one tile left alone.
  const rowCount = Math.ceil(shown.length / most);
  const perRow = Math.ceil(shown.length / rowCount);
  const rows = chunk(shown, perRow);
  const answerable = onPressTile !== undefined;

  function onLayout(e: LayoutChangeEvent) {
    const w = e.nativeEvent.layout.width;
    if (w > 0 && w !== width) setWidth(w);
  }

  const body = rows.map((row, r) => (
    <View key={r} style={styles.row}>
      {row.map(({ code, index }) => {
        const face = tileFace(code);
        const tileRing = ring?.(index) ?? null;
        const extra = note?.(index) ?? null;
        const tile = (
          <View style={styles.face}>
            <Text style={[styles.mark, { color: face.color }]}>{face.mark}</Text>
            <Text style={styles.word} numberOfLines={1}>
              {face.word}
            </Text>
          </View>
        );
        const ringStyle = [
          styles.ring,
          tileRing ? { borderColor: RING_COLOR[tileRing] } : null,
        ];
        if (answerable) {
          return (
            <Pressable
              key={`${code}-${index}`}
              onPress={() => onPressTile(index)}
              disabled={disabled}
              accessibilityRole="button"
              accessibilityLabel={extra ? `${tileName(code)}, ${extra}` : tileName(code)}
              accessibilityState={{ selected: tileRing !== null }}
              aria-selected={tileRing !== null}
              style={ringStyle}
              testID={testID ? `${testID}-${index}` : undefined}
            >
              {tile}
            </Pressable>
          );
        }
        return (
          <View
            key={`${code}-${index}`}
            style={ringStyle}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            aria-hidden={true}
          >
            {tile}
          </View>
        );
      })}
      {/* A short last row keeps the columns of the rows above. */}
      {rows.length > 1
        ? Array.from({ length: perRow - row.length }, (_, i) => (
            <View key={`pad-${i}`} style={styles.pad} />
          ))
        : null}
    </View>
  ));

  if (answerable) {
    return (
      <View style={styles.rows} testID={testID} onLayout={onLayout}>
        {body}
      </View>
    );
  }
  return (
    <View
      style={styles.rows}
      testID={testID}
      onLayout={onLayout}
      accessible
      accessibilityRole="image"
      accessibilityLabel={`Tiles: ${tileNames(shown.map((t) => t.code))}`}
    >
      {body}
    </View>
  );
}

const styles = StyleSheet.create({
  rows: { gap: GAP },
  row: {
    flexDirection: 'row',
    gap: GAP,
  },
  // The ring sits outside the face, so circling a tile never shifts it.
  ring: {
    flex: 1,
    minWidth: 0,
    maxWidth: 80,
    borderRadius: 15,
    borderWidth: 2,
    borderColor: 'transparent',
    padding: 1,
  },
  pad: { flex: 1, maxWidth: 80 },
  face: {
    minHeight: 64,
    paddingHorizontal: 2,
    paddingTop: 6,
    paddingBottom: 4,
    borderRadius: 12,
    backgroundColor: colors.neutral[100],
    borderWidth: 1,
    borderColor: colors.divider,
    borderBottomWidth: 4,
    borderBottomColor: colors.neutral[200],
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.sm,
  },
  mark: {
    fontFamily: type.bodyBold,
    fontSize: 21,
    lineHeight: 26,
  },
  word: {
    fontFamily: type.bodySemiBold,
    fontSize: type.size.helper,
    lineHeight: 20,
    color: colors.textMuted,
  },
});
