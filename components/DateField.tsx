import DateTimePicker, {
  type DateTimePickerChangeEvent,
} from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { dateStringToDate, dateToDateString } from '../lib/time';
import { colors, radius, space, type } from '../lib/theme';

type DateFieldProps = {
  /** "YYYY-MM-DD", or "" for a date the host has not chosen yet. */
  value: string;
  onChange: (next: string) => void;
  label: string; // accessibility label, e.g. "Date"
  /**
   * "YYYY-MM-DD", the earliest date this field will offer. Omitted means no
   * floor at all.
   *
   * Every caller in the app passes today, because a game dated in the past
   * saves fine and then appears nowhere: `fetchUpcomingEvents` filters
   * `ends_at >= now()` and is the only events listing there is, so a
   * mistyped year used to give a host a success redirect and an invisible
   * game. This is the cheap, helpful half of that fix -- the picker simply
   * does not offer the day. The guarantee is
   * supabase/migrations/20260824001000, which refuses the save outright: a
   * date picker constrains a DAY and the listing filters on an INSTANT, so
   * this alone could never be enough.
   */
  minimum?: string;
  /** The game form's chip: a small pill rather than a full-width field. */
  compact?: boolean;
};

/**
 * Native (iOS/Android) date picker. components/DateField.web.tsx is the web
 * counterpart — Metro's platform-extension resolution picks whichever file
 * matches the build target, so this file (and the native-only
 * @react-native-community/datetimepicker it imports) never reaches the web
 * bundle.
 *
 * The platform split mirrors components/TimeField.tsx exactly, and for the
 * same reasons: iOS renders a compact inline control that expands into a
 * popover, while Android's picker is not a visible control at all — mounting
 * it immediately opens the native modal dialog — so Android needs a visible
 * Pressable of its own, with the picker mounted only while it is open.
 *
 * An empty `value` means "no date chosen yet" — the optional "Stop repeating
 * on" field on the create-a-game screen starts there, because the alternative
 * (showing some date the host never picked) puts a value on screen that is
 * not the one being sent. `dateStringToDate('')` would be an Invalid Date and
 * the native picker cannot render one, so the picker anchors on today while
 * the Android button says so in words rather than naming a date.
 */
export default function DateField({
  value,
  onChange,
  label,
  minimum,
  compact = false,
}: DateFieldProps) {
  const [open, setOpen] = useState(false);
  const hasValue = value.length > 0;
  const date = hasValue ? dateStringToDate(value) : new Date();
  // `undefined`, not `null`: DateTimePicker treats an explicit null as a real
  // value and warns about it, where an absent prop is simply no floor.
  const minimumDate = minimum ? dateStringToDate(minimum) : undefined;

  function handleValueChange(
    _event: DateTimePickerChangeEvent,
    nextDate: Date,
  ) {
    setOpen(false);
    onChange(dateToDateString(nextDate));
  }

  function handleDismiss() {
    setOpen(false);
  }

  if (Platform.OS === 'android') {
    return (
      <View style={compact ? null : styles.container}>
        <Pressable
          style={styles.androidButton}
          onPress={() => setOpen(true)}
          accessibilityRole="button"
          accessibilityLabel={label}
          // Flat `aria-expanded`, not `accessibilityState={{ expanded: open
          // }}` (which this used to send). See components/Toggle.tsx's
          // docstring for the general defect: react-native-web's
          // createDOMProps has no handling for `accessibilityState` at all.
          // This particular branch is Android-only and never reaches web (
          // components/DateField.web.tsx is the file the web build ships),
          // so real native Android's own Pressable -- which resolves
          // `expanded: ariaExpanded ?? accessibilityState?.expanded` the same
          // way it resolves `selected`/`checked`/`disabled` -- already read
          // this state correctly either way. The flat prop is still the
          // right one to standardize on: it costs nothing here and matches
          // every other control in the app now that the web-facing ones
          // require it.
          aria-expanded={open}
        >
          <Text style={styles.androidButtonText}>
            {hasValue ? date.toLocaleDateString() : 'Pick a date'}
          </Text>
        </Pressable>
        {open ? (
          <DateTimePicker
            value={date}
            mode="date"
            display="default"
            minimumDate={minimumDate}
            onValueChange={handleValueChange}
            onDismiss={handleDismiss}
          />
        ) : null}
      </View>
    );
  }

  return (
    <View style={compact ? null : styles.container}>
      <DateTimePicker
        value={date}
        mode="date"
        display="compact"
        minimumDate={minimumDate}
        onValueChange={handleValueChange}
        accessibilityLabel={label}
        style={styles.iosPicker}
        // Tints the native compact picker's button with the design system's
        // accent colour — the one styling hook the native control exposes;
        // its chrome is otherwise system-drawn (see TimeField.tsx's identical
        // comment).
        accentColor={colors.accentColor}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  chip: {
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: radius.pill,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipText: { fontFamily: type.bodySemiBold, fontSize: 16, lineHeight: 20, color: colors.text },
  iosPicker: {
    // The library sizes itself; this only stops it from stretching past its
    // content width.
    alignSelf: 'flex-start',
  },
  androidButton: {
    // Matches components/TextField.tsx's `.input` treatment: surface
    // background, divider border, pill radius, "big" sizing.
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.divider,
    minHeight: 58,
    paddingHorizontal: space[5],
    alignItems: 'center',
    justifyContent: 'center',
  },
  // The app's "big" input size (19px, 58px min-height) — matches
  // components/TextField.tsx so this reads as the same input treatment.
  androidButtonText: {
    fontFamily: type.bodyRegular,
    fontSize: type.size.bodyLarge,
    color: colors.text,
  },
});
