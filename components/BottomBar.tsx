import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from './Text';
import { PeopleIcon, TileIcon } from './icons';
import { colors, layout, type } from '../lib/theme';

export type BottomTab = 'games' | 'groups';

/**
 * The bottom tab bar (design drift fixes §2.1): Games | + Host a game |
 * Groups. Only the two top-level screens draw it -- app/home.tsx and
 * app/groups.tsx pass it as Screen's footer -- so every pushed screen
 * (a group, a game, Profile) has no bar and only one navigation system is
 * ever on screen. Active tab in ink, inactive muted; no pill behind it.
 * The centre button is the screen's one primary action.
 */
export default function BottomBar({
  active,
  onGames,
  onGroups,
  onHost,
}: {
  active: BottomTab;
  onGames: () => void;
  onGroups: () => void;
  onHost: () => void;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 10) }]} testID="bottom-bar">
      <View style={styles.row}>
        <Tab label="Games" selected={active === 'games'} onPress={onGames} icon={(c) => <TileIcon color={c} />} />
        <Pressable
          onPress={onHost}
          accessibilityRole="button"
          accessibilityLabel="Host a game"
          style={({ pressed }) => [styles.host, pressed && styles.hostPressed]}
        >
          <Text style={styles.hostText}>+ Host a game</Text>
        </Pressable>
        <Tab label="Groups" selected={active === 'groups'} onPress={onGroups} icon={(c) => <PeopleIcon color={c} />} />
      </View>
    </View>
  );
}

function Tab({
  label,
  selected,
  onPress,
  icon,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  icon: (color: string) => React.ReactNode;
}) {
  const color = selected ? colors.text : colors.textMuted;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="tab"
      aria-selected={selected}
      accessibilityLabel={label}
      style={styles.tab}
    >
      {icon(color)}
      <Text style={[styles.tabLabel, { color }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: {
    backgroundColor: colors.neutral[100],
    borderTopWidth: 1,
    borderTopColor: colors.divider,
    paddingTop: 10,
  },
  row: {
    width: '100%',
    maxWidth: layout.contentMaxWidth,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
  },
  tab: { minWidth: 76, minHeight: 52, alignItems: 'center', justifyContent: 'center', gap: 2 },
  tabLabel: { fontFamily: type.bodySemiBold, fontSize: 16 },
  host: {
    minHeight: 52,
    paddingHorizontal: 24,
    borderRadius: 999,
    backgroundColor: colors.primary,
    borderBottomWidth: 4,
    borderBottomColor: colors.primaryLip,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hostPressed: { backgroundColor: colors.primaryPressed },
  hostText: { fontFamily: type.bodyBold, fontSize: 19, color: colors.onPrimary },
});
