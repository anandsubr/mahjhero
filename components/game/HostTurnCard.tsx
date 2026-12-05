import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../Text';
import Button from '../Button';
import Card from '../Card';
import { firstName } from '../../lib/game-page';
import type { RotationEntry } from '../../lib/host-rotation';
import { colors, space, type } from '../../lib/theme';

/**
 * Whose house is next (batch 4b-1), under the game's facts card while the
 * game has no host. The asked member sees "Host at my place" (secondary) and
 * "Pass this time" (ghost) -- the game screen's one terracotta fill stays the
 * footer's primary. Everyone else just sees whose turn it is; an organizer
 * with nobody asked can pick someone from the rotation.
 */
export default function HostTurnCard({
  askedName,
  isMe,
  isOrganizer,
  rotation,
  onAnswer,
  onAssign,
  busy,
}: {
  askedName: string | null;
  isMe: boolean;
  isOrganizer: boolean;
  rotation: RotationEntry[];
  onAnswer: (accept: boolean) => void;
  onAssign: (profileId: string) => void;
  busy: boolean;
}) {
  const [picking, setPicking] = useState(false);

  if (isMe) {
    return (
      <Card>
        <Text style={styles.title}>Your turn to host. Have it at your place?</Text>
        <View style={styles.buttons}>
          <Button variant="secondary" big={false} disabled={busy} onPress={() => onAnswer(true)} accessibilityLabel="Host at my place">
            Host at my place
          </Button>
          <Button variant="ghost" big={false} disabled={busy} onPress={() => onAnswer(false)} accessibilityLabel="Pass this time">
            Pass this time
          </Button>
        </View>
      </Card>
    );
  }

  if (askedName) {
    return (
      <Card>
        <Text style={styles.title}>{`Whose house is next? ${firstName(askedName) ?? askedName}'s turn.`}</Text>
      </Card>
    );
  }

  if (!isOrganizer) return null;

  return (
    <Card>
      <Text style={styles.title}>Nobody's hosting yet</Text>
      {picking ? (
        <View style={styles.list}>
          {rotation.map((entry) => (
            <Pressable
              key={entry.profileId}
              disabled={busy}
              onPress={() => {
                setPicking(false);
                onAssign(entry.profileId);
              }}
              accessibilityRole="button"
              accessibilityLabel={entry.name}
              style={styles.option}
            >
              <Text style={styles.optionText}>{entry.name}</Text>
            </Pressable>
          ))}
          {rotation.length === 0 ? <Text style={styles.muted}>Nobody is in the rotation yet.</Text> : null}
        </View>
      ) : (
        <View style={styles.buttons}>
          <Button variant="secondary" big={false} disabled={busy} onPress={() => setPicking(true)} accessibilityLabel="Ask someone">
            Ask someone
          </Button>
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  title: {
    fontFamily: type.bodySemiBold,
    fontSize: type.size.bodyLarge,
    color: colors.text,
  },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2], marginTop: space[3] },
  list: { marginTop: space[2] },
  option: { minHeight: 44, justifyContent: 'center', paddingVertical: space[2] },
  optionText: { fontFamily: type.bodyRegular, fontSize: type.size.bodyLarge, color: colors.accent[700] },
  muted: { fontFamily: type.bodyRegular, fontSize: type.size.helper, color: colors.textMuted },
});
