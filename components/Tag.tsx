import { StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { colors, radius, space, type } from '../lib/theme';

type TagProps = {
  children: string;
  variant?: 'accent' | 'accent2';
  /**
   * `small`: a tighter chip for crowded rows. Same 16px text as `regular`
   * (nothing under 16px, docs/design/RULES.md §5), only less padding.
   */
  size?: 'regular' | 'small';
};

/**
 * A filled chip, for the few labels that genuinely need one (a tip card's
 * "Tip", a cancelled-game marker). A role or status in a list row is NOT a
 * chip: use StatusLabel below (RULES.md §4).
 */
export default function Tag({ children, variant = 'accent', size = 'regular' }: TagProps) {
  return (
    <Text
      style={[
        styles.base,
        variant === 'accent' ? styles.accent : styles.accent2,
        size === 'small' ? styles.small : null,
      ]}
    >
      {children}
    </Text>
  );
}

type StatusLabelProps = {
  children: string;
  /**
   * `jade`: the viewer's own commitment or relationship ("Hosting",
   * "Friend"). `muted`: everything else ("Host" on someone else's row,
   * "Invited").
   */
  tone?: 'jade' | 'muted';
};

/**
 * A role or status in a list row, as a plain label rather than a chip
 * (docs/design/RULES.md §4): an 8px dot and a Figtree 600 16px word.
 */
export function StatusLabel({ children, tone = 'muted' }: StatusLabelProps) {
  const jade = tone === 'jade';
  return (
    <View style={styles.status}>
      <View style={[styles.dot, jade ? styles.dotJade : styles.dotMuted]} />
      <Text style={[styles.statusText, jade ? styles.textJade : styles.textMuted]} numberOfLines={1}>
        {children}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    alignSelf: 'flex-start',
    borderRadius: radius.pill,
    paddingHorizontal: space[3],
    paddingVertical: space[1],
    fontFamily: type.bodyBold,
    fontSize: type.size.helper,
    lineHeight: 20,
    overflow: 'hidden',
  },
  small: {
    paddingHorizontal: 10,
    paddingVertical: 2,
  },
  accent: {
    backgroundColor: colors.accent[200],
    color: colors.accent[800],
  },
  accent2: {
    backgroundColor: colors.accent2[200],
    color: colors.accent2[800],
  },
  status: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 0 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  dotJade: { backgroundColor: colors.statusDot },
  dotMuted: { backgroundColor: colors.neutral[500] },
  statusText: { fontFamily: type.bodySemiBold, fontSize: type.size.helper, lineHeight: 20 },
  textJade: { color: colors.statusText },
  textMuted: { color: colors.textMuted },
});
