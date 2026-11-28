import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../Text';
import Button from '../Button';
import ErrorBanner from '../ErrorBanner';
import { FormCard, TextRow } from '../GameForm';
import { convertNightToGroup } from '../../lib/mahj-nights';
import { colors, layout, radius, shadow, type } from '../../lib/theme';

/**
 * Keep playing? (pivot batch 3): the host turns a finished night into a
 * real group. A name (the night's title to start) and, optionally, when the
 * group usually plays -- the same two fields as Start a group
 * (app/clubs/new.tsx). Everyone who said yes comes along; anyone without an
 * account gets an email invite (convertNightToGroup sends them).
 *
 * The bottom-sheet shell is BringSomeoneSheet's / ConfirmSheet's.
 */
export default function KeepPlayingSheet({
  clubId,
  title,
  onDone,
  onClose,
}: {
  clubId: string;
  title: string;
  onDone: (groupId: string) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(title);
  const [rhythm, setRhythm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canCreate = name.trim().length > 0 && !busy;

  async function onCreate() {
    if (!canCreate) return;
    setBusy(true);
    setError(null);
    const result = await convertNightToGroup(clubId, name, rhythm);
    setBusy(false);
    if (result.error || !result.clubId) {
      setError(result.error ?? 'Could not make the group. Try again.');
      return;
    }
    onDone(result.clubId);
  }

  return (
    <Modal visible transparent animationType="slide" onRequestClose={busy ? () => {} : onClose}>
      <KeyboardAvoidingView
        style={styles.root}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <Pressable
          style={styles.scrim}
          onPress={busy ? undefined : onClose}
          accessibilityRole="button"
          accessibilityLabel="Dismiss"
        />
        <View style={styles.sheet} testID="keep-playing-sheet">
          <View style={styles.grabber} />
          <Text style={styles.heading} accessibilityRole="header">
            Keep playing
          </Text>
          <Text style={styles.body}>
            Turn this night into a group you can play with again. Everyone who said yes joins.
            Anyone who doesn't have an account yet gets an email invite.
          </Text>
          <FormCard>
            <TextRow
              label="Group name"
              value={name}
              onChangeText={(value) => {
                setName(value);
                setError(null);
              }}
              placeholder="Thursday Tiles"
              accessibilityLabel="Group name"
            />
            <TextRow
              label="When do you usually play? (optional)"
              value={rhythm}
              onChangeText={setRhythm}
              placeholder="Thursday evenings"
              accessibilityLabel="When do you usually play?"
            />
          </FormCard>
          {error ? <ErrorBanner message={error} /> : null}
          <Button
            block
            onPress={onCreate}
            disabled={!canCreate}
            loading={busy}
            accessibilityLabel="Start the group"
          >
            Start the group
          </Button>
          <Button variant="ghost" big={false} onPress={onClose} disabled={busy} accessibilityLabel="Not now">
            Not now
          </Button>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  scrim: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: colors.scrim,
  },
  sheet: {
    width: '100%',
    maxWidth: layout.contentMaxWidth,
    alignSelf: 'center',
    backgroundColor: colors.bg,
    borderTopLeftRadius: radius.card,
    borderTopRightRadius: radius.card,
    paddingTop: 10,
    paddingHorizontal: 20,
    paddingBottom: 34,
    gap: 12,
    ...shadow.lg,
  },
  grabber: {
    alignSelf: 'center',
    width: 40,
    height: 5,
    borderRadius: radius.pill,
    backgroundColor: colors.neutral[400],
    marginBottom: 6,
  },
  heading: { fontFamily: type.heading, fontSize: 22, color: colors.text },
  body: { fontFamily: type.bodyRegular, fontSize: 16, lineHeight: 22, color: colors.textMuted },
});
