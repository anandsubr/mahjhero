import { Redirect, useRouter } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../components/Text';
import ErrorBanner from '../components/ErrorBanner';
import NoticeBanner from '../components/NoticeBanner';
import CompactHeader from '../components/CompactHeader';
import { ConfirmSheet, FormCard, FormSection, TextRow } from '../components/GameForm';
import Screen from '../components/Screen';
import {
  BellIcon,
  CalendarIcon,
  CheckIcon,
  ClipboardListIcon,
  ChevronRightIcon,
  CircleHelpIcon,
  LockIcon,
  LogOutIcon,
  MessageCircleIcon,
  PeopleIcon,
  TileIcon,
  UserMinusIcon,
} from '../components/icons';
import { resetCalendarFeed } from '../lib/calendar-feed';
import { GENERIC_ERROR } from '../lib/constants';
import { openLegal } from '../lib/legal';
import { goBack } from '../lib/navigation';
import { fetchProfile, isCompleteProfile, updateProfile } from '../lib/profile';
import type { SkillLevel } from '../lib/profile';
import { useSession } from '../lib/session';
import { supabase } from '../lib/supabase';
import { colors, radius, shadow, type } from '../lib/theme';

export default function ProfileScreen() {
  const { session, loading } = useSession();
  const router = useRouter();
  const [displayName, setDisplayName] = useState('');
  const [skillLevel, setSkillLevel] = useState<SkillLevel | null>(null);
  // What the server last confirmed -- the identity row shows these, and the
  // form is "dirty" (Save changes appears) only while it differs from them.
  const [savedName, setSavedName] = useState('');
  const [savedLevel, setSavedLevel] = useState<SkillLevel | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [ready, setReady] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmingReset, setConfirmingReset] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [resetNotice, setResetNotice] = useState<string | null>(null);
  const [resetError, setResetError] = useState<string | null>(null);

  // Keyed on the user id, NOT on `session`. lib/session.tsx hands out a fresh
  // Session object on every onAuthStateChange — including TOKEN_REFRESHED,
  // which fires within the hour, and web tab focus. Depending on the object
  // would re-run this fetch and overwrite whatever the member was mid-way
  // through typing. The id only changes on a real account switch, which is
  // the one case where a refetch is correct.
  const userId = session?.user.id;

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    // Reset per-account load state before fetching. Without this an account
    // switch after a failed load leaves the previous member's error screen up
    // over the new member's profile, with `ready` already true so the spinner
    // never reappears.
    setReady(false);
    setLoadFailed(false);
    setSaved(false);
    setError(null);
    fetchProfile(userId).then((profile) => {
      if (cancelled) return;
      if (profile) {
        setDisplayName(profile.display_name);
        setSkillLevel(profile.skill_level);
        setSavedName(profile.display_name);
        setSavedLevel(profile.skill_level);
        setIsAdmin(profile.is_admin ?? false);
      } else {
        // fetchProfile never rejects — it resolves null on any failure
        // (network error, RLS denial, missing row). Falling through to a
        // blank but editable form here is a data-loss path: the member
        // re-types their name over a profile that loaded fine on the server
        // and saves it, destroying the real one. app/notifications.tsx
        // already refuses to render its form in this case; mirror that.
        setLoadFailed(true);
      }
      setReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  // Reached from Home's avatar; a deep link or reload has nothing to pop.
  const header = (
    <CompactHeader
      divider={false}
      onBack={() => goBack(router, '/home')}
      backLabel="Back to Home"
      kind={null}
      titleOnly
      title="Profile"
    />
  );

  // The `<Redirect>` below is the deliberate exception among these early
  // returns: it renders nothing, and a signed-out member belongs at sign-in.
  if (loading) {
    return (
      <Screen header={header} contentStyle={[styles.container, styles.fill]}>
        <View style={styles.centered}>
          <ActivityIndicator />
        </View>
      </Screen>
    );
  }

  if (!session) return <Redirect href="/sign-in" />;

  if (!ready) {
    return (
      <Screen header={header} contentStyle={[styles.container, styles.fill]}>
        <View style={styles.centered}>
          <ActivityIndicator />
        </View>
      </Screen>
    );
  }

  if (loadFailed) {
    return (
      <Screen header={header} contentStyle={[styles.container, styles.fill]}>
        <View style={styles.centered}>
          <Text style={styles.error}>{GENERIC_ERROR}</Text>
        </View>
      </Screen>
    );
  }

  async function onSave() {
    if (!session || saving) return;
    setError(null);
    // Also clear a prior "Saved" state before this attempt resolves — a
    // retry (or double-tap) that fails after a previous success must not
    // leave the screen showing both the new error and a stale "Saved"
    // confirmation, which would look like the failed write persisted.
    setSaved(false);
    setSaving(true);
    try {
      // updateProfile reports failure through `error` rather than throwing, so
      // the caller MUST read it. Setting `saved` unconditionally would show
      // "Saved" after a failed write and leave the member believing their
      // skill level persisted when it did not.
      const { error: saveError } = await updateProfile(session.user.id, {
        display_name: displayName,
        skill_level: skillLevel,
      });
      if (saveError) {
        setError(saveError);
        return;
      }
      setSavedName(displayName);
      setSavedLevel(skillLevel);
      setSaved(true);
    } finally {
      setSaving(false);
    }
  }

  async function onSignOut() {
    if (signingOut) return;
    setError(null);
    setSigningOut(true);
    try {
      // Fire-and-forget here left an unhandled rejection on failure and the
      // member still signed in with nothing on screen to say so.
      const { error: signOutError } = await supabase.auth.signOut();
      if (signOutError) setError(signOutError.message);
    } catch (cause) {
      console.error('signOut failed', cause);
      setError(GENERIC_ERROR);
    } finally {
      setSigningOut(false);
    }
  }

  async function onResetCalendarLink() {
    setConfirmingReset(false);
    if (resetting) return;
    setResetting(true);
    setResetNotice(null);
    setResetError(null);
    const url = await resetCalendarFeed();
    setResetting(false);
    if (url) {
      setResetNotice('New calendar link ready. Open any game, tap Add to calendar, then Subscribe to all your games.');
    } else {
      setResetError(GENERIC_ERROR);
    }
  }

  const complete = isCompleteProfile({
    display_name: displayName,
    skill_level: skillLevel,
  });
  // "Save changes" only exists while the form differs from what was last
  // loaded or saved; it stays disabled (not hidden) if that difference is
  // an incomplete profile, so the hint below explains why.
  const dirty = displayName !== savedName || skillLevel !== savedLevel;
  const canSave = complete && !saving;
  const shownName = savedName.trim() || 'Your name';

  return (
    <Screen header={header} scroll contentStyle={styles.container}>
      <View style={styles.identity} testID="profile-identity">
        <View style={styles.avatar}>
          <Text style={styles.avatarInitial}>{(savedName.trim()[0] ?? '?').toUpperCase()}</Text>
        </View>
        <View style={styles.identityText}>
          <Text numberOfLines={1} style={styles.identityName}>
            {shownName}
          </Text>
          {/* A plain label, not a chip (docs/design/RULES.md §4). */}
          {savedLevel ? <Text style={styles.levelLabel}>{LEVEL_LABELS[savedLevel]}</Text> : null}
        </View>
      </View>

      <FormSection label="About you">
        <FormCard>
          <TextRow
            label="Name"
            value={displayName}
            onChangeText={(value) => {
              setDisplayName(value);
              setSaved(false);
              setError(null);
            }}
            placeholder="Your name"
            accessibilityLabel="Display name"
          />
          {/*
            Read-only: changing the account's email is a full
            re-verification flow this app does not have yet.
          */}
          <View style={styles.field}>
            <Text style={styles.fieldLabel}>Email</Text>
            <Text style={styles.email}>{session.user.email ?? 'Not on file'}</Text>
          </View>
          <View style={styles.skillField}>
            <View>
              <Text style={styles.fieldLabel}>Skill level</Text>
              <Text style={styles.help}>Hosts use this to seat you at the right table.</Text>
            </View>
            <SkillSegmented
              value={skillLevel}
              onChange={(level) => {
                setSkillLevel(level);
                setSaved(false);
                setError(null);
              }}
            />
          </View>
        </FormCard>

        {complete ? null : (
          <Text style={styles.hint}>
            Add your name and skill level so hosts can seat you at the right table.
          </Text>
        )}
        {error ? <ErrorBanner message={error} /> : null}
        {dirty ? (
          <Pressable
            onPress={onSave}
            // Disabled while the write is in flight: a second tap would start
            // a second overlapping update whose result races the first.
            disabled={!canSave}
            accessibilityRole="button"
            accessibilityLabel="Save changes"
            aria-disabled={!canSave}
            aria-busy={saving}
            style={({ pressed }) => [
              styles.save,
              pressed && canSave && styles.savePressed,
              !canSave && !saving && styles.saveDisabled,
            ]}
          >
            {saving ? (
              <ActivityIndicator color={colors.onPrimary} />
            ) : (
              <Text style={[styles.saveText, !canSave && styles.saveTextDisabled]}>
                Save changes
              </Text>
            )}
          </Pressable>
        ) : saved ? (
          <View style={styles.saved} accessibilityLiveRegion="polite">
            <CheckIcon size={16} color={colors.accent2[700]} />
            <Text style={styles.savedText}>Saved</Text>
          </View>
        ) : null}
      </FormSection>

      <FormSection label="Settings">
        <FormCard>
          <SettingsRow
            icon={<BellIcon size={18} color={colors.accent[700]} />}
            title="Notifications"
            subtitle="Email alerts and quiet hours"
            onPress={() => router.push('/notifications')}
          />
          <SettingsRow
            icon={<PeopleIcon size={18} color={colors.accent[700]} />}
            title="Friends"
            subtitle="The people you can hold seats with"
            onPress={() => router.push('/friends')}
          />
          <SettingsRow
            icon={<UserMinusIcon size={18} color={colors.accent[700]} />}
            title="Blocked people"
            subtitle="People whose messages, posts and photos you don't see"
            onPress={() => router.push('/blocked')}
          />
          <SettingsRow
            icon={<CircleHelpIcon size={18} color={colors.accent[700]} />}
            title="How it works"
            subtitle="Getting started, and tips you've hidden"
            onPress={() => router.push('/how-it-works')}
          />
          <SettingsRow
            icon={<CalendarIcon size={18} color={colors.accent[700]} />}
            title="Reset calendar link"
            subtitle="Your old calendar link will stop working."
            busy={resetting}
            onPress={() => {
              if (resetting) return;
              setResetNotice(null);
              setResetError(null);
              setConfirmingReset(true);
            }}
          />
          {isAdmin ? (
            <SettingsRow
              icon={<MessageCircleIcon size={18} color={colors.accent[700]} />}
              title="Greetings"
              subtitle="Daily greeting. Not shown in the app right now"
              onPress={() => router.push('/admin/greetings')}
            />
          ) : null}
          {isAdmin ? (
            <SettingsRow
              icon={<TileIcon size={18} color={colors.accent[700]} />}
              title="Puzzles"
              subtitle="Tonight's warm-up for game pages"
              onPress={() => router.push('/admin/puzzles')}
            />
          ) : null}
          {isAdmin ? (
            <SettingsRow
              icon={<ClipboardListIcon size={18} color={colors.accent[700]} />}
              title="Reports"
              subtitle="Review reported content"
              onPress={() => router.push('/admin/reports')}
            />
          ) : null}
        </FormCard>
        {resetNotice ? (
          <NoticeBanner message={resetNotice} onDismiss={() => setResetNotice(null)} />
        ) : null}
        {resetError ? <ErrorBanner message={resetError} /> : null}
      </FormSection>

      <FormSection label="Legal">
        <FormCard>
          <SettingsRow
            icon={<LockIcon size={18} color={colors.accent[700]} />}
            title="Privacy policy"
            subtitle="How we handle your data"
            onPress={() => void openLegal('privacy')}
          />
          <SettingsRow
            icon={<ClipboardListIcon size={18} color={colors.accent[700]} />}
            title="Terms"
            subtitle="The rules for using MahjHero"
            onPress={() => void openLegal('terms')}
          />
        </FormCard>
      </FormSection>

      <Pressable
        onPress={() => router.push('/delete-account')}
        accessibilityRole="button"
        accessibilityLabel="Delete account"
        style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
          styles.deleteAccount,
          (pressed || hovered) && styles.deleteAccountActive,
        ]}
      >
        <Text style={styles.deleteAccountText}>Delete account</Text>
      </Pressable>

      <Pressable
        onPress={onSignOut}
        disabled={signingOut}
        accessibilityRole="button"
        accessibilityLabel="Sign out"
        aria-busy={signingOut}
        style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
          styles.signOut,
          (pressed || hovered) && styles.signOutActive,
        ]}
      >
        {signingOut ? (
          <ActivityIndicator color={colors.accent[700]} />
        ) : (
          <>
            <LogOutIcon size={18} color={colors.accent[700]} />
            <Text style={styles.signOutText}>Sign out</Text>
          </>
        )}
      </Pressable>

      {confirmingReset ? (
        <ConfirmSheet
          title="Reset calendar link?"
          body="Your old calendar link will stop working. Calendars subscribed with it stop updating."
          confirmLabel="Reset link"
          cancelLabel="Cancel"
          onConfirm={onResetCalendarLink}
          onCancel={() => setConfirmingReset(false)}
        />
      ) : null}
    </Screen>
  );
}

const LEVELS: { value: SkillLevel; label: string; filled: number }[] = [
  { value: 'beginner', label: 'Beginner', filled: 1 },
  { value: 'intermediate', label: 'Intermediate', filled: 2 },
  { value: 'advanced', label: 'Advanced', filled: 3 },
];

const LEVEL_LABELS: Record<SkillLevel, string> = {
  beginner: 'Beginner',
  intermediate: 'Intermediate',
  advanced: 'Advanced',
};

/**
 * The handoff's 3-way skill control: dots (●○○ / ●●○ / ●●●) over each label
 * in a pill track. A radiogroup, so screen readers
 * announce one grouped choice.
 */
function SkillSegmented({
  value,
  onChange,
}: {
  value: SkillLevel | null;
  onChange: (level: SkillLevel) => void;
}) {
  return (
    <View accessibilityRole="radiogroup" style={styles.segmented}>
      {LEVELS.map((level) => {
        const selected = value === level.value;
        const tint = selected ? colors.selectedText : colors.text;
        return (
          <Pressable
            key={level.value}
            onPress={() => onChange(level.value)}
            accessibilityRole="radio"
            // Flat `aria-selected` -- see components/Toggle.tsx's docstring
            // for why not `accessibilityState`.
            aria-selected={selected}
            accessibilityLabel={level.label}
            style={[styles.segment, selected && styles.segmentSelected]}
          >
            <View style={styles.dots}>
              {[0, 1, 2].map((dot) => (
                <View
                  key={dot}
                  style={[
                    styles.dot,
                    { borderColor: tint },
                    dot < level.filled && { backgroundColor: tint },
                  ]}
                />
              ))}
            </View>
            <Text style={[styles.segmentText, { color: tint }]}>
              {level.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** A whole-row button: icon, title over subtitle, and a chevron. */
function SettingsRow({
  icon,
  title,
  subtitle,
  onPress,
  busy,
}: {
  icon: ReactNode;
  title: string;
  subtitle: string;
  onPress: () => void;
  /** Disables the row and swaps the chevron for a spinner while its action runs. */
  busy?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={busy}
      aria-disabled={busy === undefined ? undefined : busy}
      aria-busy={busy === undefined ? undefined : busy}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint={subtitle}
      style={({ pressed }) => [styles.settingsRow, pressed && styles.settingsRowPressed]}
    >
      {icon}
      <View style={styles.settingsText}>
        <Text style={styles.settingsTitle}>{title}</Text>
        <Text style={styles.settingsSubtitle}>{subtitle}</Text>
      </View>
      {busy ? (
        <ActivityIndicator testID="settings-row-spinner" size="small" color={colors.accent[700]} />
      ) : (
        <ChevronRightIcon size={16} color={colors.neutral[600]} />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // The header sits outside this padding (Screen's `header` slot); the top
  // padding is the same 22 that used to separate it from the content.
  container: { paddingTop: 22, paddingHorizontal: 16, paddingBottom: 24, gap: 22 },
  fill: { flex: 1 },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  error: {
    fontFamily: type.bodyRegular,
    fontSize: type.size.body,
    color: colors.accent[800],
  },
  identity: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 4 },
  avatar: {
    width: 64,
    height: 64,
    borderRadius: radius.pill,
    backgroundColor: colors.accent2[700],
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitial: { fontFamily: type.heading, fontSize: 28, color: colors.onDark },
  identityText: { flex: 1, minWidth: 0, gap: 4, alignItems: 'flex-start' },
  identityName: { fontFamily: type.bodyBold, fontSize: 19, color: colors.text, alignSelf: 'stretch' },
  levelLabel: { fontFamily: type.bodySemiBold, fontSize: 16, lineHeight: 20, color: colors.textMuted },
  field: { paddingTop: 10, paddingHorizontal: 16, paddingBottom: 12, gap: 2 },
  fieldLabel: { fontFamily: type.bodySemiBold, fontSize: 16, lineHeight: 20, color: colors.textLabel },
  email: { fontFamily: type.bodyRegular, fontSize: 16, color: colors.neutral[800], paddingVertical: 2 },
  skillField: { paddingTop: 12, paddingHorizontal: 16, paddingBottom: 14, gap: 8 },
  help: { fontFamily: type.bodyRegular, fontSize: 16, lineHeight: 22, color: colors.textMuted },
  hint: {
    fontFamily: type.bodyRegular,
    fontSize: 16,
    lineHeight: 22,
    color: colors.textMuted,
    paddingHorizontal: 6,
  },
  segmented: {
    flexDirection: 'row',
    gap: 4,
    padding: 4,
    borderRadius: radius.pill,
    // A surface track with a hairline, so the raised selectedFill segment
    // reads on the surface card (RULES.md §3).
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.divider,
  },
  // Sized to their labels rather than equal thirds: "Intermediate" at 16px
  // does not fit a third of a 375pt phone's card.
  segment: {
    flexGrow: 1,
    flexBasis: 'auto',
    paddingHorizontal: 6,
    minHeight: 48,
    paddingVertical: 4,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  segmentSelected: { backgroundColor: colors.selectedFill, ...shadow.sm },
  segmentText: { fontFamily: type.bodyBold, fontSize: 16, lineHeight: 20 },
  dots: { flexDirection: 'row', gap: 3 },
  dot: { width: 7, height: 7, borderRadius: radius.pill, borderWidth: 2 },
  save: {
    height: 48,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    borderBottomWidth: 4,
    borderBottomColor: colors.primaryLip,
    alignItems: 'center',
    justifyContent: 'center',
  },
  savePressed: { backgroundColor: colors.primaryPressed },
  saveDisabled: { backgroundColor: colors.accent[300] },
  saveText: { fontFamily: type.bodyBold, fontSize: 16, color: colors.onPrimary },
  saveTextDisabled: { color: colors.accent[100] },
  saved: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 6 },
  savedText: { fontFamily: type.bodySemiBold, fontSize: 16, color: colors.accent2[700] },
  settingsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 62,
    paddingLeft: 16,
    paddingRight: 14,
  },
  settingsRowPressed: { opacity: 0.85 },
  settingsText: { flex: 1, minWidth: 0, gap: 1 },
  settingsTitle: { fontFamily: type.bodySemiBold, fontSize: 16, lineHeight: 20, color: colors.text },
  settingsSubtitle: {
    fontFamily: type.bodyRegular,
    fontSize: 16,
    lineHeight: 20,
    color: colors.textMuted,
  },
  signOut: {
    height: 50,
    borderRadius: 20,
    backgroundColor: colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  deleteAccount: {
    minHeight: 44,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deleteAccountActive: { backgroundColor: colors.accent[100] },
  deleteAccountText: { fontFamily: type.bodyBold, fontSize: 16, color: colors.accent[800] },
  signOutActive: { backgroundColor: colors.accent[100] },
  signOutText: { fontFamily: type.bodyBold, fontSize: 16, color: colors.accent[700] },
});
