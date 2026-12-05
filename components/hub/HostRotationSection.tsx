import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '../Text';
import Button from '../Button';
import ErrorBanner from '../ErrorBanner';
import HomePlaceSheet from './HomePlaceSheet';
import { colors, space, type } from '../../lib/theme';
import { fetchProfile } from '../../lib/profile';
import {
  defaultPlaceName,
  fetchHostRotation,
  joinHostRotation,
  leaveHostRotation,
  moveInHostRotation,
  removeFromHostRotation,
  updateMyHomePlace,
  type HomePlace,
  type RotationEntry,
} from '../../lib/host-rotation';

/**
 * "Host rotation" on a group's Members tab (batch 4b-1): who takes turns
 * hosting and where. Any member can add themself with a place; organizers
 * can reorder and remove. Only mounted when the group has `hosts_rotate`.
 */
export default function HostRotationSection({
  clubId,
  isOrganizer,
  myId,
}: {
  clubId: string;
  isOrganizer: boolean;
  myId: string | null;
}) {
  const [entries, setEntries] = useState<RotationEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sheet, setSheet] = useState<{ mode: 'join' | 'edit'; initial: HomePlace } | null>(null);

  const load = useCallback(async () => {
    const next = await fetchHostRotation(clubId);
    if (next) setEntries(next);
  }, [clubId]);

  useEffect(() => {
    void load();
  }, [load]);

  const mine = entries?.find((e) => e.profileId === myId) ?? null;

  async function run(action: Promise<{ error: string | null }>) {
    setError(null);
    const { error: actionError } = await action;
    if (actionError) setError(actionError);
    await load();
  }

  async function openJoin() {
    const profile = myId ? await fetchProfile(myId) : null;
    setSheet({
      mode: 'join',
      initial: { name: defaultPlaceName(profile?.display_name ?? null), address: '', locality: '' },
    });
  }

  function openEdit(entry: RotationEntry) {
    setSheet({
      mode: 'edit',
      initial: {
        name: entry.placeName,
        address: entry.addressLine ?? '',
        locality: entry.locality ?? '',
      },
    });
  }

  async function onSave(place: HomePlace): Promise<string | null> {
    if (!sheet) return null;
    const { error: saveError } =
      sheet.mode === 'join'
        ? await joinHostRotation(clubId, place)
        : await updateMyHomePlace(clubId, place);
    if (saveError) return saveError;
    setSheet(null);
    await load();
    return null;
  }

  if (!entries) return null;

  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.heading}>Host rotation</Text>
      {error ? <ErrorBanner message={error} /> : null}

      {entries.map((entry, index) => {
        const isMe = entry.profileId === myId;
        return (
          <View key={entry.profileId} style={styles.row}>
            <Text style={styles.rowText}>
              {`${entry.position}. ${entry.name}${entry.locality ? ` · ${entry.locality}` : ''}`}
            </Text>
            <View style={styles.actions}>
              {isMe ? (
                <>
                  <Button
                    variant="secondary"
                    big={false}
                    accessibilityLabel="Edit my place"
                    onPress={() => openEdit(entry)}
                  >
                    Edit my place
                  </Button>
                  <Button
                    accessibilityLabel="Leave the rotation"
                    variant="ghost"
                    big={false}
                    onPress={() => void run(leaveHostRotation(clubId))}
                  >
                    Leave the rotation
                  </Button>
                </>
              ) : null}
              {isOrganizer ? (
                <>
                  {index > 0 ? (
                    <Button
                      variant="ghost"
                      big={false}
                      accessibilityLabel={`Move ${entry.name} up`}
                      onPress={() =>
                        void run(moveInHostRotation(clubId, entry.profileId, entry.position - 1))
                      }
                    >
                      Move up
                    </Button>
                  ) : null}
                  {index < entries.length - 1 ? (
                    <Button
                      variant="ghost"
                      big={false}
                      accessibilityLabel={`Move ${entry.name} down`}
                      onPress={() =>
                        void run(moveInHostRotation(clubId, entry.profileId, entry.position + 1))
                      }
                    >
                      Move down
                    </Button>
                  ) : null}
                  {!isMe ? (
                    <Button
                      variant="ghost"
                      big={false}
                      accessibilityLabel={`Remove ${entry.name} from the rotation`}
                      onPress={() => void run(removeFromHostRotation(clubId, entry.profileId))}
                    >
                      Remove
                    </Button>
                  ) : null}
                </>
              ) : null}
            </View>
          </View>
        );
      })}

      {!mine && myId ? (
        <Button
          variant="secondary"
          big={false}
          accessibilityLabel="Add me to the rotation"
          onPress={() => void openJoin()}
        >
          Add me to the rotation
        </Button>
      ) : null}

      {sheet ? (
        <HomePlaceSheet initial={sheet.initial} onSave={onSave} onClose={() => setSheet(null)} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: space[2], paddingBottom: space[3] },
  heading: { fontFamily: type.bodyBold, fontSize: type.size.body, color: colors.text },
  row: { gap: space[1] },
  rowText: { fontFamily: type.bodyRegular, fontSize: type.size.body, color: colors.text },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
});
