import { useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../Text';
import TextField from '../TextField';
import Button from '../Button';
import ErrorBanner from '../ErrorBanner';
import { colors, layout, radius, shadow, type } from '../../lib/theme';
import type { HomePlace } from '../../lib/host-rotation';

/**
 * Where a member hosts when it is their turn in the group's host rotation:
 * a name, a street address and a town. Only the group sees the address.
 * Same bottom-sheet shell as BringSomeoneSheet / CalendarLinkSheet.
 *
 * `onSave` may return an error message to show in the sheet (or null /
 * nothing when it worked; the caller closes the sheet then).
 */
export default function HomePlaceSheet({
  initial,
  onSave,
  onClose,
}: {
  initial: HomePlace;
  onSave: (place: HomePlace) => Promise<string | null | void> | string | null | void;
  onClose: () => void;
}) {
  const [name, setName] = useState(initial.name);
  const [address, setAddress] = useState(initial.address);
  const [town, setTown] = useState(initial.locality);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canSave = name.trim().length > 0 && !saving;

  async function save() {
    if (!canSave) return;
    setSaving(true);
    setError(null);
    try {
      const result = await onSave({
        name: name.trim(),
        address: address.trim(),
        locality: town.trim(),
      });
      if (typeof result === 'string') setError(result);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.root}>
        <Pressable
          style={styles.scrim}
          onPress={onClose}
          accessible={false}
          focusable={false}
          aria-hidden
          importantForAccessibility="no-hide-descendants"
        />
        <View style={styles.sheet} testID="home-place-sheet">
          <Text accessibilityRole="header" style={styles.heading}>Your place</Text>
          <TextField label="Name of your place" value={name} onChangeText={setName} maxLength={80} />
          <TextField
            label="Street address"
            value={address}
            onChangeText={setAddress}
            maxLength={200}
            autoComplete="street-address"
          />
          <TextField label="Town" value={town} onChangeText={setTown} maxLength={80} />
          <Text style={styles.hint}>Only people in this group see your address.</Text>
          {error ? <ErrorBanner message={error} /> : null}
          <Button
            accessibilityLabel="Save my place"
            onPress={() => void save()}
            disabled={!canSave}
            loading={saving}
          >
            Save my place
          </Button>
          <Button variant="ghost" accessibilityLabel="Never mind" onPress={onClose}>
            Never mind
          </Button>
        </View>
      </View>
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
    paddingTop: 16,
    paddingHorizontal: 20,
    paddingBottom: 34,
    gap: 12,
    ...shadow.lg,
  },
  heading: { fontFamily: type.bodyBold, fontSize: 17, color: colors.text },
  hint: { fontFamily: type.bodyRegular, fontSize: 16, color: colors.textMuted },
});
