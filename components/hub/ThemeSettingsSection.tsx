import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../Text';
import ErrorBanner from '../ErrorBanner';
import ThemeBand, { BAND_HEIGHT } from './ThemeBand';
import { fetchClubTheme, setClubTheme } from '../../lib/club-theme';
import { findTheme, PICKER_THEMES, type NightTheme } from '../../lib/themes';
import { colors, radius, space, type } from '../../lib/theme';

/**
 * Group settings -> Theme (pivot batch 4a): the art band across the top of
 * the group's screens. Organizers pick one of the free themes, or none
 * (the default: no band). Self-contained -- it reads and saves the theme
 * itself -- so the settings screen only has to place it.
 *
 * A theme no longer offered (Peony) stays listed while it's the group's
 * current one, so the host can see what they have before changing it.
 */
export default function ThemeSettingsSection({ clubId }: { clubId: string }) {
  const [current, setCurrent] = useState<string | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  // Synchronous double-tap guard, as for the other settings controls.
  const busyRef = useRef(false);
  const [saving, setSaving] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    setCurrent(undefined);
    void fetchClubTheme(clubId).then((id) => {
      if (live) setCurrent(id);
    });
    return () => {
      live = false;
    };
  }, [clubId]);

  async function choose(id: string | null) {
    if (busyRef.current || id === current) return;
    busyRef.current = true;
    setSaving(id ?? 'none');
    setError(null);
    try {
      if (await setClubTheme(clubId, id)) setCurrent(id);
      else setError('Could not change the theme. Try again.');
    } finally {
      busyRef.current = false;
      setSaving(null);
    }
  }

  // Still loading: the section waits rather than showing "None" selected.
  if (current === undefined) return null;

  const currentTheme = findTheme(current);
  const options: NightTheme[] = [...PICKER_THEMES];
  if (currentTheme && !options.some((t) => t.id === currentTheme.id)) options.push(currentTheme);

  return (
    <View style={styles.section} testID="theme-settings">
      <Text style={styles.sectionTitle} accessibilityRole="header">
        Theme
      </Text>
      <Text style={styles.help}>Art across the top of your group's page.</Text>
      <View style={styles.options} accessibilityRole="radiogroup" accessibilityLabel="Group theme">
        {options.map((t) => (
          <Option
            key={t.id}
            label={t.name}
            selected={current === t.id}
            disabled={saving !== null}
            onPress={() => void choose(t.id)}
          >
            <ThemeBand theme={t} />
          </Option>
        ))}
        <Option
          label="No theme"
          selected={current === null}
          disabled={saving !== null}
          onPress={() => void choose(null)}
        >
          <View style={styles.none} />
        </Option>
      </View>
      {error ? <ErrorBanner message={error} /> : null}
    </View>
  );
}

function Option({
  label,
  selected,
  disabled,
  onPress,
  children,
}: {
  label: string;
  selected: boolean;
  disabled: boolean;
  onPress: () => void;
  children: React.ReactNode;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="radio"
      accessibilityLabel={label}
      aria-checked={selected}
      accessibilityState={{ checked: selected, disabled }}
      style={[styles.option, selected && styles.optionSelected]}
    >
      {children}
      <Text style={styles.optionName}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  section: { gap: space[3] },
  sectionTitle: { fontFamily: type.bodyBold, fontSize: type.size.body, color: colors.text },
  help: {
    fontFamily: type.bodyRegular,
    fontSize: type.size.helper,
    color: colors.textMuted,
    lineHeight: 24,
  },
  options: { gap: space[3] },
  // The same card as the night create picker (app/nights/new.tsx).
  option: {
    gap: 8,
    padding: 8,
    borderRadius: 24,
    backgroundColor: colors.surface,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  optionSelected: { borderColor: colors.accent2[600] },
  optionName: {
    fontFamily: type.bodySemiBold,
    fontSize: 16,
    lineHeight: 20,
    color: colors.text,
    paddingHorizontal: 4,
    paddingBottom: 2,
  },
  none: {
    height: BAND_HEIGHT,
    borderRadius: radius.md,
    backgroundColor: colors.bg,
  },
});
