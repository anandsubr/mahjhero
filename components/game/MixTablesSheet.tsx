import { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../Text';
import Button from '../Button';
import { suggestReseat, type ReseatPlan, type ReseatPlayer, type ReseatTable } from '../../lib/reseat';
import { colors, layout, radius, shadow, space, type } from '../../lib/theme';

/**
 * Mix tables (batch 4b-2): a bottom sheet over a scrim, as OfferDatesSheet.
 * It suggests a balanced, mixed seating (keeping people where they are when it
 * can), the host can shuffle for another, and "Use this seating" is the
 * sheet's one terracotta fill.
 */
export default function MixTablesSheet({
  visible,
  tables,
  players,
  onApply,
  onClose,
  onShuffle,
  busy,
  error = null,
}: {
  visible: boolean;
  tables: ReseatTable[];
  players: ReseatPlayer[];
  onApply: (plan: ReseatPlan) => void;
  onClose: () => void;
  /** Called when the host shuffles, so the screen can clear a stale error. */
  onShuffle?: () => void;
  busy: boolean;
  /** Why the seating could not be applied, or the seating-changed notice. */
  error?: string | null;
}) {
  const [plan, setPlan] = useState<ReseatPlan | null>(null);

  // A fresh suggestion each time the sheet opens, and again when the seating
  // underneath it changes (keyed by content, so a parent re-render does not
  // throw away a shuffle).
  const signature = JSON.stringify([tables, players]);
  useEffect(() => {
    if (visible) setPlan(suggestReseat(tables, players, { keepPlaces: true }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, signature]);

  const names = useMemo(() => new Map(players.map((p) => [p.bookingId, p.name])), [players]);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.root}>
        <Pressable
          style={styles.scrim}
          onPress={busy ? undefined : onClose}
          accessibilityRole="button"
          accessibilityLabel="Dismiss"
        />
        <View style={styles.sheet} testID="mix-tables-sheet">
          <View style={styles.grabber} />
          <Text style={styles.title}>Mix tables</Text>
          {plan && !plan.enoughExperienced ? (
            <Text style={styles.helper}>Not enough experienced players for every table</Text>
          ) : null}

          <ScrollView style={styles.scroll} contentContainerStyle={styles.tables}>
            {plan
              ? plan.tables.map((table) => {
                  const label = tables.find((t) => t.id === table.tableId)?.label ?? '';
                  return (
                    <View key={table.tableId} style={styles.table}>
                      <Text style={styles.tableLabel}>{label}</Text>
                      {table.bookingIds.map((id) => (
                        <View key={id} style={styles.nameRow}>
                          <Text style={styles.name}>{names.get(id) ?? 'Former member'}</Text>
                          {plan.moved.includes(id) ? <Text style={styles.moved}>moved</Text> : null}
                        </View>
                      ))}
                    </View>
                  );
                })
              : null}
          </ScrollView>

          {error ? (
            <Text style={styles.error} accessibilityRole="alert" accessibilityLiveRegion="polite">
              {error}
            </Text>
          ) : null}

          <Button
            block
            disabled={busy || !plan || plan.moved.length === 0}
            loading={busy}
            onPress={() => plan && onApply(plan)}
            accessibilityLabel="Use this seating"
          >
            Use this seating
          </Button>
          <Button
            variant="secondary"
            block
            big={false}
            disabled={busy}
            onPress={() => {
              onShuffle?.();
              setPlan(suggestReseat(tables, players, { keepPlaces: false }));
            }}
            accessibilityLabel="Shuffle again"
          >
            Shuffle again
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
  scroll: { maxHeight: 320, flexGrow: 0 },
  tables: { gap: space[2] },
  table: { gap: 2 },
  tableLabel: { fontFamily: type.bodySemiBold, fontSize: 16, lineHeight: 22, color: colors.text },
  nameRow: { flexDirection: 'row', alignItems: 'baseline', gap: space[1] },
  name: { fontFamily: type.bodyRegular, fontSize: 16, lineHeight: 24, color: colors.text },
  moved: { fontFamily: type.bodyRegular, fontSize: 16, lineHeight: 24, color: colors.textMuted },
  error: { fontFamily: type.bodySemiBold, fontSize: 16, lineHeight: 22, color: colors.accent[700] },
});
