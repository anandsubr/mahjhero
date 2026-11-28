import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '../Text';
import { ChevronLeftIcon, SettingsIcon, ShareIcon } from '../icons';
import SectionButtons from './SectionButtons';
import ThemeBand from './ThemeBand';
import { hubSections, shareClubCode, type HubSection } from '../../lib/club-hub';
import { shareGroupLink } from '../../lib/group-link';
import type { Club } from '../../lib/clubs';
import type { NightTheme } from '../../lib/themes';
import { colors, layout, radius, type } from '../../lib/theme';

const COPIED_MS = 2000;

/**
 * The group screen's header (design drift fixes §2.3, docs/design/
 * drift-fixes/club.png): on the page background, not a dark cover. Back,
 * the group's name in DM Serif Display, a share button (the join link,
 * /j/<token>, goes out through the share sheet; the group code when the link
 * is off or unknown, so there's no "Group code" line here), and
 * the settings gear for hosts. Under the name, how many members it has.
 * Then the Board / Games / Photos / Members tabs with an ink underline.
 *
 * A group with a theme (pivot batch 4a) gets a slim art band above all of
 * that (components/hub/ThemeBand.tsx); one without looks as it always has.
 */
export default function ClubHubHeader({
  club,
  memberCount,
  joinToken = null,
  theme = null,
  canManage,
  active,
  onBack,
  onSettings,
  onSelect,
}: {
  club: Club;
  memberCount: number | null;
  /** The group's join-link token while the link is on; null shares the group code. */
  joinToken?: string | null;
  /** The group's theme; null (no theme) draws no band. */
  theme?: NightTheme | null;
  canManage: boolean;
  active: HubSection;
  onBack: () => void;
  onSettings: () => void;
  onSelect: (s: HubSection) => void;
}) {
  const insets = useSafeAreaInsets();
  const [copied, setCopied] = useState(false);
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (copiedTimer.current) clearTimeout(copiedTimer.current);
    };
  }, []);

  async function onShare() {
    const result = joinToken
      ? await shareGroupLink(club.name, joinToken)
      : await shareClubCode(club.name, club.code);
    if (!mounted.current || result !== 'copied') return;
    if (copiedTimer.current) clearTimeout(copiedTimer.current);
    setCopied(true);
    copiedTimer.current = setTimeout(() => {
      copiedTimer.current = null;
      setCopied(false);
    }, COPIED_MS);
  }

  const subtitle = copied
    ? 'Invite copied. Paste it into a text.'
    : memberCount === null
      ? ''
      : `${memberCount} ${memberCount === 1 ? 'member' : 'members'}`;

  return (
    <View style={styles.header} testID="club-hub-header">
      <View style={[styles.column, { paddingTop: insets.top + 16 }]}>
        {theme ? (
          <View style={styles.bandRow}>
            <ThemeBand theme={theme} />
          </View>
        ) : null}
        <View style={styles.topRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back to home"
            onPress={onBack}
            style={({ pressed }) => [styles.back, pressed && styles.pressed]}
          >
            <ChevronLeftIcon size={26} color={colors.text} />
          </Pressable>
          <View style={styles.titleBlock}>
            <Text style={styles.name} numberOfLines={2} accessibilityRole="header">
              {club.name}
            </Text>
            {subtitle ? (
              <Text style={styles.subtitle} accessibilityLiveRegion="polite" aria-live="polite">
                {subtitle}
              </Text>
            ) : null}
          </View>
          {canManage ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Group settings"
              onPress={onSettings}
              style={({ pressed }) => [styles.circle, pressed && styles.circlePressed]}
            >
              <SettingsIcon size={22} color={colors.text} />
            </Pressable>
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Invite people to this group"
            onPress={onShare}
            style={({ pressed }) => [styles.circle, pressed && styles.circlePressed]}
          >
            <ShareIcon size={22} color={colors.text} />
          </Pressable>
        </View>
        <SectionButtons
          active={active}
          onSelect={onSelect}
          sections={hubSections(club.advanced_enabled)}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { width: '100%', backgroundColor: colors.bg },
  column: { width: '100%', maxWidth: layout.contentMaxWidth, alignSelf: 'center', gap: 22 },
  // The band sits in from the edges like the rows under it, and closer to
  // the name than the column's 22 gap.
  bandRow: { paddingHorizontal: 16, marginBottom: -8 },
  topRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingHorizontal: 12 },
  back: {
    width: 44,
    height: 44,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { backgroundColor: colors.surface },
  titleBlock: { flex: 1, minWidth: 0, paddingTop: 2 },
  name: { fontFamily: type.heading, fontSize: 34, lineHeight: 40, color: colors.text },
  subtitle: { fontFamily: type.bodyRegular, fontSize: 16, color: colors.textMuted, marginTop: 4 },
  circle: {
    width: 44,
    height: 44,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  circlePressed: { backgroundColor: colors.neutral[300] },
});
