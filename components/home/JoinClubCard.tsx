import { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '../Text';
import { joinClubByCode, normalizeClubCode } from '../../lib/clubs';
import { GENERIC_ERROR } from '../../lib/constants';
import { colors, radius, type } from '../../lib/theme';

/** "Join a club" by code (Design V3 2a, Clubs). Instant join; errors inline. */
export default function JoinClubCard({ onJoined }: { onJoined: (clubId: string) => void }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  // Synchronous guard: `busy` state doesn't update until the next render, so
  // a double tap (or Enter plus a tap) could otherwise send two joins.
  const busyRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const disabled = busy || code.length === 0;

  async function submit() {
    if (disabled || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    let result: Awaited<ReturnType<typeof joinClubByCode>>;
    try {
      result = await joinClubByCode(code);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
    if (result.error || !result.clubId) {
      setError(result.error ?? GENERIC_ERROR);
      return;
    }
    setCode('');
    onJoined(result.clubId);
  }

  return (
    <View style={styles.card}>
      <Text style={styles.title}>Join a group</Text>
      <View style={styles.row}>
        <TextInput
          accessibilityLabel="Group code"
          placeholder="Group code"
          placeholderTextColor={colors.neutral[600]}
          value={code}
          onChangeText={(t) => {
            setCode(normalizeClubCode(t));
            setError(null);
          }}
          onSubmitEditing={() => void submit()}
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={16}
          // Tracking only on the typed code: the placeholder reads in plain
          // case with no letter-spacing (Linen & Jade §4).
          style={[styles.input, code.length > 0 && styles.inputFilled]}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Join"
          disabled={disabled}
          onPress={() => void submit()}
          style={[styles.join, disabled && styles.joinDisabled]}
        >
          {busy ? (
            <ActivityIndicator color={colors.text} />
          ) : (
            <Text style={[styles.joinText, disabled && styles.joinTextDisabled]}>Join</Text>
          )}
        </Pressable>
      </View>
      {error ? <Text style={styles.error} accessibilityLiveRegion="polite">{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderRadius: 24, padding: 16, gap: 10 },
  title: { fontFamily: type.bodyBold, fontSize: 17, color: colors.text },
  row: { flexDirection: 'row', gap: 8 },
  input: {
    flex: 1, minHeight: 48, borderRadius: radius.pill, backgroundColor: colors.bg,
    paddingHorizontal: 16, fontFamily: type.bodyBold, fontSize: 16, color: colors.text,
  },
  inputFilled: { letterSpacing: 2 },
  join: {
    // Secondary (docs/design/RULES.md §2): the screen's primary is elsewhere.
    minWidth: 76, minHeight: 48, borderRadius: radius.pill, backgroundColor: colors.neutral[100],
    borderWidth: 1, borderColor: colors.divider,
    alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18,
  },
  joinDisabled: { backgroundColor: colors.neutral[300] },
  joinText: { fontFamily: type.bodyBold, fontSize: 16, color: colors.text },
  joinTextDisabled: { color: colors.neutral[600] },
  error: { fontFamily: type.bodySemiBold, fontSize: 16, color: colors.accent[700] },
});
