import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '../Text';
import Button from '../Button';
import Card from '../Card';
import { colors, space, type } from '../../lib/theme';

/**
 * Standing seats (batch 4b-1), under a repeating game's seats. A member can
 * hold a seat in every game of the series; the organizer sees who holds one
 * and can release anyone. Buttons are secondary/ghost: the game screen's one
 * terracotta fill stays the footer's primary.
 */
export default function StandingSeatRow({
  label,
  holders,
  limit,
  mine,
  isOrganizer,
  onClaim,
  onRelease,
  busy,
  waitlistedNote = 0,
}: {
  label: string;
  holders: { profileId: string; name: string }[];
  /** null = unlimited. */
  limit: number | null;
  mine: boolean;
  isOrganizer: boolean;
  onClaim: () => void;
  /** No argument: my own seat. A profile id: an organizer releasing that member. */
  onRelease: (profileId?: string) => void;
  busy: boolean;
  /** Games the last claim could only waitlist me for. */
  waitlistedNote?: number;
}) {
  const [confirming, setConfirming] = useState(false);
  const full = limit !== null && holders.length >= limit;
  const count =
    limit === null
      ? `${holders.length} standing seats held`
      : `${holders.length} of ${limit} standing seats held`;

  return (
    <Card>
      {mine ? (
        <>
          <Text style={styles.title}>You have a standing seat</Text>
          {waitlistedNote > 0 ? (
            <Text style={styles.muted}>
              {`You're on the waitlist for ${waitlistedNote} ${
                waitlistedNote === 1 ? 'game that was' : 'games that were'
              } already full.`}
            </Text>
          ) : null}
          {confirming ? (
            <View style={styles.confirm}>
              <Text style={styles.body}>
                Give up your standing seat? You'll be taken out of the games it booked you into.
              </Text>
              <View style={styles.buttons}>
                <Button
                  variant="secondary"
                  big={false}
                  disabled={busy}
                  onPress={() => {
                    setConfirming(false);
                    onRelease();
                  }}
                  accessibilityLabel="Give it up"
                >
                  Give it up
                </Button>
                <Button
                  variant="ghost"
                  big={false}
                  disabled={busy}
                  onPress={() => setConfirming(false)}
                  accessibilityLabel="Keep it"
                >
                  Keep it
                </Button>
              </View>
            </View>
          ) : (
            <View style={styles.buttons}>
              <Button
                variant="ghost"
                big={false}
                disabled={busy}
                onPress={() => setConfirming(true)}
                accessibilityLabel="Give up my standing seat"
              >
                Give up my standing seat
              </Button>
            </View>
          )}
        </>
      ) : full ? (
        <Text style={styles.title}>Standing seats are full</Text>
      ) : (
        <>
          <View style={styles.buttons}>
            <Button variant="secondary" big={false} disabled={busy} onPress={onClaim} accessibilityLabel={label}>
              {label}
            </Button>
          </View>
          <Text style={styles.muted}>{count}</Text>
        </>
      )}

      {isOrganizer && holders.length > 0 ? (
        <View style={styles.holders}>
          {holders.map((holder) => (
            <View key={holder.profileId} style={styles.holder}>
              <Text style={styles.body}>{holder.name}</Text>
              <Button
                variant="ghost"
                big={false}
                disabled={busy}
                onPress={() => onRelease(holder.profileId)}
                accessibilityLabel={`Release ${holder.name}'s standing seat`}
              >
                Release
              </Button>
            </View>
          ))}
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  title: { fontFamily: type.bodySemiBold, fontSize: type.size.bodyLarge, color: colors.text },
  body: { fontFamily: type.bodyRegular, fontSize: type.size.bodyLarge, color: colors.text },
  muted: {
    fontFamily: type.bodyRegular,
    fontSize: type.size.helper,
    color: colors.textMuted,
    marginTop: space[2],
  },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2], marginTop: space[3] },
  confirm: { marginTop: space[3] },
  holders: { marginTop: space[3] },
  holder: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space[2] },
});
