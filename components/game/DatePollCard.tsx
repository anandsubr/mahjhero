import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../Text';
import Button from '../Button';
import Card from '../Card';
import TextField from '../TextField';
import { optionDateLabel, optionLabel, type DatePoll, type DatePollOption } from '../../lib/date-poll';
import { colors, radius, space, type } from '../../lib/theme';

const CURRENT = 'current';
const keyOf = (option: DatePollOption) => option.id ?? CURRENT;

function mineOf(poll: DatePoll): Set<string> {
  return new Set(poll.options.filter((option) => option.mine).map(keyOf));
}

/**
 * The game's date poll (batch 4b-2). The current date is always the first
 * row. Voter mode: a checkbox per date and a secondary "Save my dates" (the
 * game screen already has its own primary). Host mode: no checkboxes -- the
 * host is choosing, not voting -- but "Move to <date>" on each other date
 * (asking first, inline like the leave confirm in GameFacts) and "Keep
 * <date>", which closes the poll without asking.
 */
export default function DatePollCard({
  poll,
  timezone,
  mode,
  onSave,
  onChoose,
  needsName = false,
  name = '',
  onNameChange,
  busy,
}: {
  poll: DatePoll;
  timezone: string;
  mode: 'host' | 'voter';
  onSave: (currentWorks: boolean, optionIds: string[]) => void;
  onChoose?: (optionId: string | null) => void;
  /** A guest voting by link says who they are first. */
  needsName?: boolean;
  name?: string;
  onNameChange?: (name: string) => void;
  busy: boolean;
}) {
  const [picked, setPicked] = useState<Set<string>>(() => mineOf(poll));
  const [confirming, setConfirming] = useState<DatePollOption | null>(null);

  // A refreshed poll is the new starting point only when its options change
  // (a save, a new vote); a reload with the same content keeps unsaved
  // toggles. Counts are left out on purpose: other people voting must not
  // wipe mine.
  const optionsKey = poll.options
    .map((option) => `${keyOf(option)}|${option.mine ? 1 : 0}|${option.starts_at}`)
    .join(',');
  useEffect(() => {
    setPicked(mineOf(poll));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [optionsKey]);

  const saved = mineOf(poll);
  const changed = picked.size !== saved.size || [...picked].some((key) => !saved.has(key));
  const nameMissing = needsName && name.trim() === '';

  function toggle(key: string) {
    setPicked((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function save() {
    const ids = poll.options
      .filter((option) => option.id !== null && picked.has(option.id))
      .map((option) => option.id as string);
    onSave(picked.has(CURRENT), ids);
  }

  const current = poll.options.find((option) => option.id === null);

  return (
    <Card background={colors.neutral[100]} style={styles.card}>
      <Text style={styles.title}>Which dates work for you?</Text>

      {poll.options.map((option) => {
        const key = keyOf(option);
        const on = picked.has(key);
        const dateLabel = optionDateLabel(option.starts_at, timezone);
        const body = (
          <>
            {mode === 'voter' ? (
              <View aria-hidden style={[styles.box, on && styles.boxOn]}>
                {on ? <Text style={styles.tick}>{'✓'}</Text> : null}
              </View>
            ) : null}
            <View style={styles.rowText}>
              <Text style={styles.label}>{optionLabel(option.starts_at, timezone)}</Text>
              <View style={styles.meta}>
                {option.id === null ? <Text style={styles.tag}>Current date</Text> : null}
                <Text style={styles.count}>{`${option.count} can make it`}</Text>
              </View>
            </View>
          </>
        );
        return (
          <View key={key} style={styles.optionBlock}>
            {mode === 'voter' ? (
              <Pressable
                onPress={() => toggle(key)}
                disabled={busy}
                accessibilityRole="checkbox"
                aria-checked={on}
                accessibilityLabel={optionLabel(option.starts_at, timezone)}
                style={styles.row}
              >
                {body}
              </Pressable>
            ) : (
              <View style={styles.row}>{body}</View>
            )}

            {mode === 'host' && option.id !== null && confirming?.id !== option.id ? (
              <Pressable
                onPress={() => setConfirming(option)}
                disabled={busy}
                accessibilityRole="button"
                accessibilityLabel={`Move to ${dateLabel}`}
                style={styles.link}
              >
                <Text style={styles.linkText}>{`Move to ${dateLabel}`}</Text>
              </Pressable>
            ) : null}

            {mode === 'host' && option.id === null ? (
              <Pressable
                onPress={() => onChoose?.(null)}
                disabled={busy}
                accessibilityRole="button"
                accessibilityLabel={`Keep ${dateLabel}`}
                style={styles.link}
              >
                <Text style={styles.linkText}>{`Keep ${dateLabel}`}</Text>
              </Pressable>
            ) : null}

            {mode === 'host' && confirming?.id === option.id ? (
              <View style={styles.confirm}>
                <Text style={styles.confirmText}>
                  {`Move the game to ${optionLabel(option.starts_at, timezone)}? Everyone booked gets an alert, and guests get an email.`}
                </Text>
                <View style={styles.confirmButtons}>
                  <Button
                    variant="secondary"
                    big={false}
                    disabled={busy}
                    onPress={() => {
                      setConfirming(null);
                      onChoose?.(option.id);
                    }}
                    accessibilityLabel="Move it"
                  >
                    Move it
                  </Button>
                  <Button
                    variant="ghost"
                    big={false}
                    disabled={busy}
                    onPress={() => setConfirming(null)}
                    accessibilityLabel="Not yet"
                  >
                    Not yet
                  </Button>
                </View>
              </View>
            ) : null}
          </View>
        );
      })}

      {mode === 'voter' ? (
        <View style={styles.footer}>
          {needsName ? (
            <TextField
              label="Your name"
              value={name}
              onChangeText={onNameChange}
              autoComplete="name"
              maxLength={60}
            />
          ) : null}
          <View style={styles.confirmButtons}>
            <Button
              variant="secondary"
              big={false}
              disabled={busy || !changed || nameMissing || !current}
              onPress={save}
              accessibilityLabel="Save my dates"
            >
              Save my dates
            </Button>
          </View>
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 24, gap: space[2] },
  title: { fontFamily: type.bodySemiBold, fontSize: type.size.bodyLarge, color: colors.text },
  optionBlock: { gap: space[1] },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[3], minHeight: 44, paddingVertical: space[1] },
  box: {
    width: 28,
    height: 28,
    borderRadius: radius.sm,
    borderWidth: 2,
    borderColor: colors.neutral[400],
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  boxOn: { borderColor: colors.accent[700] },
  tick: { fontFamily: type.bodyBold, fontSize: 16, color: colors.accent[700] },
  rowText: { flex: 1, minWidth: 0, gap: 2 },
  label: { fontFamily: type.bodySemiBold, fontSize: 16, lineHeight: 22, color: colors.text },
  meta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space[2] },
  tag: { fontFamily: type.bodySemiBold, fontSize: 16, color: colors.accent[700] },
  count: { fontFamily: type.bodyRegular, fontSize: 16, lineHeight: 22, color: colors.textMuted },
  link: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  linkText: { fontFamily: type.bodySemiBold, fontSize: 16, color: colors.accent[700] },
  confirm: { gap: 10, paddingTop: 4 },
  confirmText: { fontFamily: type.bodyRegular, fontSize: 16, lineHeight: 22, color: colors.text },
  confirmButtons: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  footer: { gap: space[3], marginTop: space[2] },
});
