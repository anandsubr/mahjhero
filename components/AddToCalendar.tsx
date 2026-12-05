import { useEffect, useRef, useState } from 'react';
import { Linking, Platform, Pressable, StyleSheet, View } from 'react-native';
import { Text } from './Text';
import Button from './Button';
import CalendarLinkSheet from './hub/CalendarLinkSheet';
import { CalendarIcon } from './icons';
import { getMyCalendarFeedUrl, webcalUrl } from '../lib/calendar-feed';
import { googleCalendarUrl, icsDataUrl, type CalendarFacts } from '../lib/mahj-nights';
import { colors, type } from '../lib/theme';

/**
 * Add to calendar on a game's screen (design drift fixes §2.3: it moved
 * here from the group's Games footer, where there was no one game to add).
 * Opens to this game in Google Calendar or as an .ics file, plus
 * "Subscribe to all your games" -- the calendar feed the old footer button
 * gave, so nothing it did is lost.
 */
export default function AddToCalendar({ facts, uid }: { facts: CalendarFacts; uid: string }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.wrap} testID="add-to-calendar">
      <Pressable
        onPress={() => setOpen(!open)}
        accessibilityRole="button"
        accessibilityLabel="Add to calendar"
        aria-expanded={open}
        style={({ pressed }) => [styles.toggle, pressed && styles.togglePressed]}
      >
        <CalendarIcon size={20} color={colors.text} />
        <Text style={styles.toggleText}>Add to calendar</Text>
      </Pressable>
      {open ? <CalendarOptions facts={facts} uid={uid} /> : null}
    </View>
  );
}

/**
 * The choices Add to calendar opens to: this game in Google Calendar or as
 * an .ics file, and "Subscribe to all your games". The game screen's facts
 * card opens these from its own "Add to calendar" link.
 */
export function CalendarOptions({ facts, uid }: { facts: CalendarFacts; uid: string }) {
  const [sheetUrl, setSheetUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const busy = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  function downloadIcs() {
    const href = icsDataUrl(facts, uid);
    if (Platform.OS === 'web') {
      const a = document.createElement('a');
      a.href = href;
      a.download = 'mahjhero-game.ics';
      a.click();
    } else {
      void Linking.openURL(href);
    }
  }

  async function subscribe() {
    if (busy.current) return;
    busy.current = true;
    setFailed(false);
    const url = await getMyCalendarFeedUrl();
    busy.current = false;
    if (!mounted.current) return;
    if (!url) {
      setFailed(true);
      return;
    }
    if (Platform.OS === 'web') {
      setSheetUrl(url);
      return;
    }
    try {
      await Linking.openURL(webcalUrl(url));
    } catch {
      if (mounted.current) setSheetUrl(url);
    }
  }

  return (
    <View style={styles.options} testID="calendar-options">
      <View style={styles.row}>
        <Button variant="secondary" big={false} onPress={() => Linking.openURL(googleCalendarUrl(facts))} accessibilityLabel="Google Calendar">
          Google Calendar
        </Button>
        <Button variant="secondary" big={false} onPress={downloadIcs} accessibilityLabel="Apple or Outlook (.ics)">
          Apple or Outlook
        </Button>
      </View>
      <Pressable onPress={() => void subscribe()} accessibilityRole="button" accessibilityLabel="Subscribe to all your games">
        <Text style={styles.link}>Subscribe to all your games ›</Text>
      </Pressable>
      {failed ? <Text style={styles.error}>Could not get your calendar link.</Text> : null}
      <CalendarLinkSheet visible={sheetUrl !== null} url={sheetUrl ?? ''} onClose={() => setSheetUrl(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10, alignItems: 'flex-start' },
  toggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 999,
    backgroundColor: colors.surface,
  },
  togglePressed: { backgroundColor: colors.neutral[300] },
  toggleText: { fontFamily: type.bodySemiBold, fontSize: 16, color: colors.text },
  options: { gap: 8 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  link: { fontFamily: type.bodySemiBold, fontSize: 16, color: colors.accent[700], minHeight: 44, paddingTop: 10 },
  error: { fontFamily: type.bodySemiBold, fontSize: 16, color: colors.accent[700] },
});
