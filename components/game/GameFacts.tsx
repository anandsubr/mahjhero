import { useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../Text';
import Button from '../Button';
import { CalendarOptions } from '../AddToCalendar';
import { CalendarIcon, MapPinIcon } from '../icons';
import type { CalendarFacts } from '../../lib/mahj-nights';
import { colors, radius, shadow, type } from '../../lib/theme';

/**
 * The game screen's facts card (design drift fixes §2.4.4): when and where,
 * two rows on `neutral-100` under a hairline, each with a trailing
 * accent-700 text link -- "Add to calendar" (opening the calendar choices
 * under the row) and "Directions" (the venue in maps). It replaces the old
 * inline date/place line and the standalone Add to calendar pill.
 *
 * `notes` are the game's other one-liners (moved from the usual time, the
 * fee, the series), drawn muted at the foot of the card. `onLeave` adds
 * the seated player's quiet "Can't make it?" link, which asks once before
 * it gives up the seat.
 */
export default function GameFacts({
  date,
  time,
  place,
  placeDetail,
  calendar,
  directionsUrl,
  notes = [],
  onLeave,
  busy = false,
}: {
  date: string;
  time: string;
  place: string;
  placeDetail: string | null;
  /** Omitted (cancelled or finished game): no Add to calendar link. */
  calendar?: { facts: CalendarFacts; uid: string };
  directionsUrl: string | null;
  notes?: string[];
  onLeave?: () => void;
  busy?: boolean;
}) {
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);

  return (
    <View style={styles.card} testID="game-facts">
      <View style={styles.row}>
        <View aria-hidden>
          <CalendarIcon size={24} color={colors.textMuted} />
        </View>
        <View style={styles.value}>
          <Text style={styles.primary}>{date}</Text>
          <Text style={styles.secondary}>{time}</Text>
        </View>
        {calendar ? (
          <Pressable
            onPress={() => setCalendarOpen(!calendarOpen)}
            accessibilityRole="button"
            accessibilityLabel="Add to calendar"
            aria-expanded={calendarOpen}
            hitSlop={8}
            style={({ pressed }) => [styles.link, pressed ? styles.linkPressed : null]}
          >
            <Text style={styles.linkText}>Add to calendar</Text>
          </Pressable>
        ) : null}
      </View>
      {calendar && calendarOpen ? (
        <View style={styles.inset}>
          <CalendarOptions facts={calendar.facts} uid={calendar.uid} />
        </View>
      ) : null}

      <View style={[styles.row, styles.divided]}>
        <View aria-hidden>
          <MapPinIcon size={24} color={colors.textMuted} />
        </View>
        <View style={styles.value}>
          <Text style={styles.primary}>{place}</Text>
          {placeDetail ? <Text style={styles.secondary}>{placeDetail}</Text> : null}
        </View>
        {directionsUrl ? (
          <Pressable
            onPress={() => void Linking.openURL(directionsUrl)}
            accessibilityRole="link"
            accessibilityLabel={`Directions to ${place}`}
            hitSlop={8}
            style={({ pressed }) => [styles.link, pressed ? styles.linkPressed : null]}
          >
            <Text style={styles.linkText}>Directions</Text>
          </Pressable>
        ) : null}
      </View>

      {notes.length > 0 || onLeave ? (
        <View style={[styles.foot, styles.divided]}>
          {notes.map((note) => (
            <Text key={note} style={styles.note}>
              {note}
            </Text>
          ))}
          {onLeave && !confirmLeave ? (
            <Pressable
              onPress={() => setConfirmLeave(true)}
              accessibilityRole="button"
              accessibilityLabel="Can't make it?"
              style={styles.leaveLink}
            >
              <Text style={styles.leaveText}>Can't make it?</Text>
            </Pressable>
          ) : null}
          {onLeave && confirmLeave ? (
            <View style={styles.confirm}>
              <Text style={styles.confirmText}>Give up your seat? Someone on the waitlist may take it.</Text>
              <View style={styles.confirmButtons}>
                <Button
                  variant="secondary"
                  big={false}
                  disabled={busy}
                  onPress={() => {
                    setConfirmLeave(false);
                    onLeave();
                  }}
                  accessibilityLabel="Leave this game"
                >
                  Leave this game
                </Button>
                <Button
                  variant="ghost"
                  big={false}
                  disabled={busy}
                  onPress={() => setConfirmLeave(false)}
                  accessibilityLabel="Keep my seat"
                >
                  Keep my seat
                </Button>
              </View>
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.neutral[100],
    borderRadius: 24,
    ...shadow.sm,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 14,
    paddingHorizontal: 18,
  },
  divided: { borderTopWidth: 1, borderTopColor: colors.divider },
  value: { flex: 1, minWidth: 0 },
  primary: {
    fontFamily: type.bodySemiBold,
    fontSize: 18,
    lineHeight: 24,
    color: colors.text,
  },
  secondary: {
    fontFamily: type.bodyRegular,
    fontSize: 16,
    lineHeight: 22,
    color: colors.textMuted,
  },
  link: {
    minHeight: 44,
    justifyContent: 'center',
    borderRadius: radius.sm,
  },
  linkPressed: { opacity: 0.7 },
  linkText: {
    fontFamily: type.bodySemiBold,
    fontSize: 16,
    color: colors.accent[700],
  },
  inset: { paddingHorizontal: 18, paddingBottom: 14 },
  foot: { paddingVertical: 12, paddingHorizontal: 18, gap: 4 },
  note: {
    fontFamily: type.bodyRegular,
    fontSize: 16,
    lineHeight: 22,
    color: colors.textMuted,
  },
  leaveLink: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  leaveText: {
    fontFamily: type.bodySemiBold,
    fontSize: 16,
    color: colors.textMuted,
    textDecorationLine: 'underline',
  },
  confirm: { gap: 10, paddingTop: 4 },
  confirmText: {
    fontFamily: type.bodyRegular,
    fontSize: 16,
    lineHeight: 22,
    color: colors.text,
  },
  confirmButtons: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
