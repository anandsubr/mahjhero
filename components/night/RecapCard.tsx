import { useEffect, useState } from 'react';
import { Image, Platform, StyleSheet, View } from 'react-native';
import { Text } from '../Text';
import Button from '../Button';
import { colors, radius, shadow, type } from '../../lib/theme';
import { canShareImage, fetchRecapKey, recapImageUrl, shareRecap, type ShareOutcome } from '../../lib/recap';

/**
 * The recap card on a finished Mahj Night (pivot batch 3): a scaled-down
 * preview of the story-sized recap image and a button to share or save it.
 *
 * Only for people who were there. A yes guest's RSVP secret goes straight
 * into the image URL; a signed-in member or host without one first gets a
 * short-lived recap key. With neither, or when the image comes back 404 (the
 * night-recap function said no), the card hides itself.
 */
export default function RecapCard({
  token,
  secret,
  signedIn,
  title,
}: {
  token: string;
  secret?: string | null;
  signedIn: boolean;
  title: string;
}) {
  const [url, setUrl] = useState<string | null>(
    secret ? recapImageUrl(token, { secret }) : null,
  );
  const [hidden, setHidden] = useState(!secret && !signedIn);
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<ShareOutcome | null>(null);

  useEffect(() => {
    if (secret) {
      setUrl(recapImageUrl(token, { secret }));
      setHidden(false);
      return;
    }
    if (!signedIn) {
      setUrl(null);
      setHidden(true);
      return;
    }
    let live = true;
    setUrl(null);
    setHidden(false);
    fetchRecapKey(token).then((key) => {
      if (!live) return;
      if (key) setUrl(recapImageUrl(token, { key }));
      else setHidden(true);
    });
    return () => {
      live = false;
    };
  }, [token, secret, signedIn]);

  if (hidden || !url) return null;

  const share = canShareImage();
  const label = share ? 'Share recap' : 'Save image';

  async function onPress() {
    if (!url) return;
    setBusy(true);
    setOutcome(null);
    const result = await shareRecap(url, title);
    setBusy(false);
    setOutcome(result);
  }

  return (
    <View style={styles.card} testID="recap-card">
      <Text style={styles.heading} accessibilityRole="header">
        Your night, in one picture
      </Text>
      <Text style={styles.body}>A picture of {title} to share with the people who were there.</Text>
      <View style={styles.previewWrap}>
        <Image
          source={{ uri: url }}
          style={styles.preview}
          resizeMode="cover"
          accessibilityLabel={`Recap of ${title}`}
          onError={() => setHidden(true)}
          testID="recap-preview"
        />
      </View>
      <Button variant="secondary" onPress={onPress} loading={busy} accessibilityLabel={label}>
        {label}
      </Button>
      {outcome === 'saved' && Platform.OS === 'web' ? <Text style={styles.body}>Saved to your downloads.</Text> : null}
      {outcome === 'failed' ? (
        <Text style={styles.body}>Could not get the picture. Try again.</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderRadius: 20, padding: 16, gap: 10 },
  heading: { fontFamily: type.heading, fontSize: 22, color: colors.text },
  body: { fontFamily: type.bodyRegular, fontSize: 16, lineHeight: 22, color: colors.textMuted },
  previewWrap: { alignItems: 'center', paddingVertical: 4 },
  preview: {
    width: 180,
    aspectRatio: 9 / 16,
    borderRadius: radius.md,
    backgroundColor: colors.photoPlaceholder,
    ...shadow.sm,
  },
});
