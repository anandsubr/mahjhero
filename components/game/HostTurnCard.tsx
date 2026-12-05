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
 * game has no host. The game screen renders it only on the game the group's
 * ask is on. The asked member sees "Host at my place" (secondary) and
 * "Pass this time" (ghost) -- the game screen's one terracotta fill stays the
 * footer's primary. Everyone else sees whose turn it is. An organizer can
 * always pick someone from the rotation by hand: "Ask someone" when nobody
 * is asked, "Ask someone else" (ghost) while someone is.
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

  if (!askedName && !isOrganizer) return null;

  const title = askedName
    ? `Whose house is next? ${firstName(askedName) ?? askedName}'s turn.`
    : "Nobody's hosting yet";

  if (!isOrganizer) {
    return (
      <Card>
        <Text style={styles.title}>{title}</Text>
      </Card>
    );
  }

  return (
    <Card>
      <Text style={styles.title}>{title}</Text>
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
          {askedName ? (
            <Button variant="ghost" big={false} disabled={busy} onPress={() => setPicking(true)} accessibilityLabel="Ask someone else">
              Ask someone else
            </Button>
          ) : (
            <Button variant="secondary" big={false} disabled={busy} onPress={() => setPicking(true)} accessibilityLabel="Ask someone">
              Ask someone
            </Button>
          )}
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
