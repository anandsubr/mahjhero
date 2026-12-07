import { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../Text';
import Button from '../Button';
import DateField from '../DateField';
import TimeField from '../TimeField';
import { StartTimeRow } from '../GameForm';
import { dateToDateString } from '../../lib/time';
import { colors, layout, radius, shadow, space, type } from '../../lib/theme';

const MAX_ROWS = 3;

type Row = { key: number; date: string; time: string };

/** The game's club-local date ("YYYY-MM-DD") and wall time ("HH:MM"). */
function localParts(startsAt: string, timezone: string): { date: string; time: string } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(startsAt));
  const get = (kind: string) => parts.find((part) => part.type === kind)?.value ?? '';
  return { date: `${get('year')}-${get('month')}-${get('day')}`, time: `${get('hour')}:${get('minute')}` };
}

function dayAfter(date: string): string {
  const [year, month, day] = date.split('-').map(Number);
  const next = new Date(Date.UTC(year, month - 1, day + 1));
  return next.toISOString().slice(0, 10);
}

/**
 * Offer other dates (batch 4b-2): a bottom sheet over a scrim, as
 * BringSomeoneSheet. Up to 3 date and time rows; the game's current date stays
 * the first choice. "Start the poll" is the sheet's one terracotta fill.
 */
export default function OfferDatesSheet({
  visible,
  timezone,
  currentStartsAt,
  onSubmit,
  onClose,
  busy,
  error = null,
}: {
  visible: boolean;
  timezone: string;
  currentStartsAt: string;
  onSubmit: (options: { date: string; time: string }[]) => void;
  onClose: () => void;
  busy: boolean;
  /** Why the poll could not start; shown inside the sheet. */
  error?: string | null;
}) {
  const [today] = useState(() => dateToDateString(new Date()));
  const initial = () => {
    const current = localParts(currentStartsAt, timezone);
    return [{ key: 0, date: dayAfter(current.date), time: current.time }];
  };
  const [rows, setRows] = useState<Row[]>(initial);
  const [nextKey, setNextKey] = useState(1);

  // Each time the sheet opens it starts fresh.
  useEffect(() => {
    if (visible) {
      setRows(initial());
      setNextKey(1);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  function update(key: number, change: Partial<Row>) {
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...change } : row)));
  }

  function addRow() {
    setRows((current) => {
      const last = current[current.length - 1];
      return [...current, { key: nextKey, date: dayAfter(last.date), time: last.time }];
    });
    setNextKey((key) => key + 1);
  }

  const complete = rows.every((row) => row.date !== '' && row.time !== '');

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.root}>
        <Pressable
          style={styles.scrim}
          onPress={busy ? undefined : onClose}
          accessibilityRole="button"
          accessibilityLabel="Dismiss"
        />
        <View style={styles.sheet} testID="offer-dates-sheet">
          <View style={styles.grabber} />
          <Text style={styles.title}>Offer other dates</Text>
          <Text style={styles.helper}>Your current date stays as the first choice.</Text>

          {rows.map((row, index) => (
            <View key={row.key} style={styles.rowBlock}>
              <StartTimeRow>
                <DateField
                  value={row.date}
                  onChange={(date) => update(row.key, { date })}
                  label={`Date ${index + 1}`}
                  minimum={today}
                  compact
                />
                <TimeField
                  value={row.time}
                  onChange={(time) => update(row.key, { time })}
                  label={`Start time ${index + 1}`}
                  compact
                />
              </StartTimeRow>
              {index > 0 ? (
                <Pressable
                  onPress={() => setRows((current) => current.filter((r) => r.key !== row.key))}
                  disabled={busy}
                  accessibilityRole="button"
                  accessibilityLabel={`Remove date ${index + 1}`}
                  style={styles.link}
                >
                  <Text style={styles.linkText}>Remove</Text>
                </Pressable>
              ) : null}
            </View>
          ))}

          {rows.length < MAX_ROWS ? (
            <Pressable
              onPress={addRow}
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel="Add another date"
              style={styles.link}
            >
              <Text style={styles.linkText}>Add another date</Text>
            </Pressable>
          ) : null}

          {error ? (
            <Text style={styles.error} accessibilityRole="alert" accessibilityLiveRegion="polite">
              {error}
            </Text>
          ) : null}

          <Button
            block
            disabled={busy || !complete}
            loading={busy}
            onPress={() => onSubmit(rows.map(({ date, time }) => ({ date, time })))}
            accessibilityLabel="Start the poll"
          >
            Start the poll
          </Button>
          <Button variant="ghost" block big={false} disabled={busy} onPress={onClose} accessibilityLabel="Never mind">
            Never mind
          </Button>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  scrim: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: colors.scrim },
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
    gap: space[2],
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
  title: { fontFamily: type.heading, fontSize: type.size.h3, color: colors.text },
  helper: { fontFamily: type.bodyRegular, fontSize: type.size.helper, lineHeight: 22, color: colors.textMuted },
  error: { fontFamily: type.bodySemiBold, fontSize: 16, lineHeight: 22, color: colors.accent[700] },
  rowBlock: { gap: space[1] },
  link: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  linkText: { fontFamily: type.bodySemiBold, fontSize: 16, color: colors.accent[700] },
});
