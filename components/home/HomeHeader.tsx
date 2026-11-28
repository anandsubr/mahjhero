import { Image, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../Text';
import { BellIcon, MessageCircleIcon } from '../icons';
import { colors, type } from '../../lib/theme';

/**
 * Home's header (Design V3 2a): app icon and wordmark on the left, the
 * Alerts bell (with an unread dot) and the Profile avatar on the right.
 */
export default function HomeHeader({
  initial,
  unread,
  messagesUnread,
  onMessages,
  onAlerts,
  onProfile,
}: {
  initial: string;
  unread: boolean;
  messagesUnread: boolean;
  onMessages: () => void;
  onAlerts: () => void;
  onProfile: () => void;
}) {
  return (
    <View style={styles.row}>
      <Image
        source={require('../../assets/icon.png')}
        style={styles.icon}
        accessibilityIgnoresInvertColors
      />
      <Text style={styles.wordmark} accessibilityRole="header">MahjHero</Text>
      <View style={styles.spacer} />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={messagesUnread ? 'Messages, unread' : 'Messages'}
        onPress={onMessages}
        style={styles.alerts}
      >
        <MessageCircleIcon size={26} color={colors.text} />
        {messagesUnread ? <View style={styles.dot} /> : null}
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={unread ? 'Alerts, unread' : 'Alerts'}
        onPress={onAlerts}
        style={styles.alerts}
      >
        <BellIcon size={26} color={colors.text} />
        {unread ? <View style={styles.dot} /> : null}
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Profile"
        onPress={onProfile}
        style={styles.avatar}
      >
        <Text style={styles.initial}>{initial}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 8, paddingBottom: 12 },
  // Design drift fixes §2.2: 44pt logo tile, wordmark in DM Serif 28.
  icon: { width: 44, height: 44, borderRadius: 12 },
  wordmark: { fontFamily: type.heading, fontSize: 28, color: colors.text },
  spacer: { flex: 1 },
  alerts: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // The notification dot: one of terracotta's sanctioned small marks.
  dot: {
    position: 'absolute',
    top: 7,
    right: 8,
    width: 9,
    height: 9,
    borderRadius: 4.5,
    backgroundColor: colors.primary,
    borderWidth: 1.5,
    borderColor: colors.bg,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.accent2[700],
    alignItems: 'center',
    justifyContent: 'center',
  },
  initial: { fontFamily: type.bodyBold, fontSize: 20, color: colors.onDark },
});
