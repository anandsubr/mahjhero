import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../Text';
import MahjongTile from '../MahjongTile';
import { ChevronLeftIcon, ShareIcon } from '../icons';
import { glyphForClub } from '../../lib/dashboard';
import { colors, radius, type } from '../../lib/theme';

/**
 * The game screen's header (design drift fixes §2.4.1): a back chevron, the
 * group as a mini tile with its name in muted Figtree 600 16px (as the host
 * typed it), and a share button on a `surface` circle. No hairline under it.
 * `clubId` null draws just the back chevron, for the loading and error states.
 */
export default function GameHeader({
  onBack,
  clubId,
  clubName,
  onShare,
  shareNote,
}: {
  onBack: () => void;
  clubId: string | null;
  clubName: string;
  onShare?: () => void;
  /** Replaces the group name for a moment -- "Link copied." */
  shareNote?: string | null;
}) {
  return (
    <View style={styles.header}>
      <Pressable
        onPress={onBack}
        accessibilityRole="button"
        accessibilityLabel="Back"
        hitSlop={{ left: 2, right: 2 }}
        style={({ pressed }) => [styles.round, pressed ? styles.pressed : null]}
      >
        <ChevronLeftIcon color={colors.text} size={24} />
      </Pressable>

      <View style={styles.group}>
        {clubId ? (
          <>
            <View aria-hidden testID="game-header-group-tile">
              <MahjongTile suit={glyphForClub(clubId)} size="mini" />
            </View>
            <Text
              numberOfLines={1}
              style={[styles.groupName, shareNote ? styles.note : null]}
              testID="game-header-group"
              accessibilityLiveRegion={shareNote ? 'polite' : undefined}
            >
              {shareNote ?? clubName}
            </Text>
          </>
        ) : null}
      </View>

      {onShare ? (
        <Pressable
          onPress={onShare}
          accessibilityRole="button"
          accessibilityLabel="Share this game"
          style={({ pressed }) => [styles.round, styles.share, pressed ? styles.sharePressed : null]}
        >
          <ShareIcon size={22} color={colors.text} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 60,
    paddingTop: 6,
    paddingRight: 16,
    paddingBottom: 4,
    paddingLeft: 8,
  },
  round: {
    width: 44,
    height: 44,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { backgroundColor: colors.surface },
  share: { backgroundColor: colors.surface },
  sharePressed: { backgroundColor: colors.neutral[300] },
  group: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  groupName: {
    flexShrink: 1,
    minWidth: 0,
    fontFamily: type.bodySemiBold,
    fontSize: 16,
    lineHeight: 20,
    color: colors.textMuted,
  },
  note: { color: colors.statusText },
});
