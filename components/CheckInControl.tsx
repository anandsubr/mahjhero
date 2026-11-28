import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from './Text';
import type { AttendanceState } from '../lib/attendance';
import { colors, space, type } from '../lib/theme';

type Props = {
  /** Null means not determined — nobody has said anything about this person. */
  state: AttendanceState | null;
  /** `null` clears the record. */
  onChange: (next: AttendanceState | null) => void;
  disabled?: boolean;
  busy?: boolean;
  /** The person this control is about. Names them for a screen reader. */
  label: string;
};

/**
 * Two buttons, three states.
 *
 * Pressing the choice that is already active CLEARS it rather than doing
 * nothing — that is the undo, and it is the only way back to "not
 * determined". A separate third button for "clear" was considered and
 * rejected: at the door the host is tapping fast, and a mis-tap has to be
 * fixable by tapping the same place again.
 *
 * `aria-pressed`, not `accessibilityState={{ selected }}`: react-native-web
 * does not forward `accessibilityState` to the DOM at all, so a screen
 * reader would announce two identical unlabelled buttons. Toggle.tsx carries
 * the full write-up of that trap; `aria-disabled`/`aria-busy` below follow
 * the same flat-prop pattern Button.tsx uses for the identical reason.
 *
 * The selected choice is an "on" toggle, so it is ink (docs/design/RULES.md
 * §3): a `colors.neutral[900]` fill with a `colors.onDark` label, and the
 * border switches from the neutral `colors.divider` to the same ink. This
 * replaced the old pastel tints (jade for Here, terracotta `accent[300]` for
 * Not coming) under the drift rules -- a selected state is never a
 * terracotta fill -- and it is a stronger signal than they were: the tints
 * sat only 1.23-1.27:1 off the page background and needed a 2px-to-4px
 * border jump to be seen standing up in a dim hall, where an ink pill next
 * to an outlined one is unmistakable. Cream on neutral-900 is far past AA;
 * the label is also bold when selected, so weight signals it as well as
 * colour.
 *
 * Used by all three surfaces — the door list, the event screen, and Your
 * games — so a host and a member cannot end up with controls that behave
 * differently.
 */
export default function CheckInControl({
  state,
  onChange,
  disabled = false,
  busy = false,
  label,
}: Props) {
  const isDisabled = disabled || busy;
  // `display_name` has no non-empty constraint and defaults to `''`
  // (lib/clubs.ts / event_attendance) -- an unnamed member's row used to
  // render "Here: " with a trailing space, silently announcing nothing to
  // a screen reader. Trimmed, not just falsy-checked: a name that is pure
  // whitespace is exactly as unhelpful as an empty string.
  const safeLabel = label.trim() ? label : 'this person';

  function press(choice: AttendanceState) {
    if (isDisabled) return;
    onChange(state === choice ? null : choice);
  }

  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Here: ${safeLabel}`}
        aria-pressed={state === 'arrived'}
        disabled={isDisabled}
        aria-disabled={isDisabled}
        aria-busy={busy}
        onPress={() => press('arrived')}
        style={[
          styles.choice,
          state === 'arrived' && styles.choiceOn,
          isDisabled && styles.dim,
        ]}
      >
        <Text style={[styles.text, state === 'arrived' && styles.textOn]}>Here</Text>
      </Pressable>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Not coming: ${safeLabel}`}
        aria-pressed={state === 'no_show'}
        disabled={isDisabled}
        aria-disabled={isDisabled}
        aria-busy={busy}
        onPress={() => press('no_show')}
        style={[
          styles.choice,
          state === 'no_show' && styles.choiceOn,
          isDisabled && styles.dim,
        ]}
      >
        <Text style={[styles.text, state === 'no_show' && styles.textOn]}>Not coming</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: space[2] },
  choice: {
    paddingVertical: space[2],
    paddingHorizontal: space[3],
    borderRadius: 999,
    borderWidth: 2,
    borderColor: colors.divider,
  },
  // An "on" toggle is ink -- see this file's docstring.
  choiceOn: {
    backgroundColor: colors.neutral[900],
    borderColor: colors.neutral[900],
  },
  dim: { opacity: 0.4 },
  text: { fontFamily: type.bodyRegular, fontSize: type.size.body, color: colors.text },
  textOn: { fontFamily: type.bodyBold, color: colors.onDark },
});
