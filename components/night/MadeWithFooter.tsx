import { Linking, Platform, StyleSheet, View } from 'react-native';
import { Text } from '../Text';
import { colors, type } from '../../lib/theme';

export const MADE_WITH_URL = 'https://mahjhero.com/?src=event_footer';
export const ALBUM_URL = 'https://www.youtube.com/playlist?list=PLINbUyFbdxBc';

/**
 * The Christmas album only shows in season: 1 November to 6 January,
 * by the viewer's local date.
 */
export function isAlbumSeason(now: Date = new Date()): boolean {
  const m = now.getMonth();
  return m === 10 || m === 11 || (m === 0 && now.getDate() <= 6);
}

/**
 * "Made with MahjHero" line at the very end of the public event page. Not
 * themed: card-series themes never reach past the event header and art
 * (CLAUDE.md). Hidden from the host by the caller.
 */
export default function MadeWithFooter({ now }: { now?: Date } = {}) {
  // `href` is a react-native-web extension of Text; it renders a real
  // anchor that opens in the same tab. Native has no anchors.
  const webProps = Platform.OS === 'web' ? ({ href: MADE_WITH_URL } as object) : {};
  // The album opens in a new tab so the guest keeps the invite open.
  const albumWebProps =
    Platform.OS === 'web'
      ? ({ href: ALBUM_URL, hrefAttrs: { target: '_blank', rel: 'noopener' } } as object)
      : {};
  return (
    <View style={styles.wrap} testID="made-with-footer">
      <Text
        accessibilityRole="link"
        style={styles.text}
        onPress={Platform.OS === 'web' ? undefined : () => void Linking.openURL(MADE_WITH_URL)}
        {...webProps}
      >
        Made with MahjHero · Host your own Mahj Night
      </Text>
      {isAlbumSeason(now) ? (
        <Text
          accessibilityRole="link"
          style={[styles.text, styles.album]}
          onPress={Platform.OS === 'web' ? undefined : () => void Linking.openURL(ALBUM_URL)}
          {...albumWebProps}
        >
          Play A Very Merry Mahjong on YouTube
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', paddingTop: 16, paddingBottom: 8 },
  text: {
    fontFamily: type.bodyRegular,
    fontSize: 16,
    lineHeight: 22,
    color: colors.textMuted,
    textAlign: 'center',
    textDecorationLine: 'underline',
  },
  album: { marginTop: 8 },
});
