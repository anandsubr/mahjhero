import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../../../components/Text';
import Button from '../../../components/Button';
import CompactHeader from '../../../components/CompactHeader';
import ErrorBanner from '../../../components/ErrorBanner';
import { ConfirmSheet } from '../../../components/GameForm';
import ClubCodeField from '../../../components/home/ClubCodeField';
import ClubCover from '../../../components/hub/ClubCover';
import ThemeSettingsSection from '../../../components/hub/ThemeSettingsSection';
import { setPuzzleEnabled } from '../../../lib/puzzles';
import { setHostsRotate } from '../../../lib/host-rotation';
import Screen from '../../../components/Screen';
import TextField from '../../../components/TextField';
import Toggle from '../../../components/Toggle';
import { pickImages } from '../../../lib/attachments';
import {
  getClubCoverUrl,
  removeClubCover,
  setClubCoverColor,
  uploadClubCover,
} from '../../../lib/club-cover';
import { COVER_COLORS, type CoverColor } from '../../../lib/club-hub';
import {
  canInvite,
  fetchClub,
  fetchMyRoles,
  setClubAdvanced,
  setClubCode,
  setDefaultGameMode,
  setRecapsEnabled,
  type Club,
  type ClubRole,
} from '../../../lib/clubs';
import {
  AREA_MAX,
  copyGroupLink,
  fetchGroupLinkSettings,
  setClubArea,
  setLinkRequiresApproval,
  shareGroupLink,
  type GroupLinkSettings,
} from '../../../lib/group-link';
import { resetNightLink, setNightLinkEnabled } from '../../../lib/mahj-nights';
import { useSession } from '../../../lib/session';
import { colors, radius, space, type } from '../../../lib/theme';

type State =
  | { status: 'loading' }
  | { status: 'failed' }
  | {
      status: 'ready';
      club: Club;
      role: ClubRole | null;
      coverUrl: string | null;
      /** The join link (pivot batch 3); null if it could not be read. */
      link: GroupLinkSettings | null;
    };

/**
 * The group header no longer shows a cover (design drift fixes §2.3: group
 * screens sit on bg), so the Cover controls are hidden. Hidden, not deleted:
 * the saved photo and colour stay, and this flag brings them back.
 */
const SHOW_COVER = false;

/**
 * Club settings (organizers only): the invite link (share, approval, on/off,
 * reset, area), the theme (components/hub/ThemeSettingsSection.tsx), the cover photo and colour, the club code, the invite-only
 * default for new games, and links to Venues and Import a roster. Reached from the hub header's gear; everyone else is
 * sent to the hub's Games section.
 *
 * The hub layout (app/clubs/[id]/(hub)/_layout.tsx) reloads its club when
 * it regains focus, so a cover or code changed here shows in its header
 * as soon as the organizer goes back.
 */
export default function ClubSettingsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { session, loading } = useSession();
  const userId = session?.user.id;
  const [state, setState] = useState<State>({ status: 'loading' });
  const loadSeq = useRef(0);

  const [coverBusy, setCoverBusy] = useState<'upload' | 'remove' | 'color' | null>(null);
  const [coverError, setCoverError] = useState<string | null>(null);
  const [refreshFailed, setRefreshFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [codeDraft, setCodeDraft] = useState<string | null>(null);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [codeSaving, setCodeSaving] = useState(false);
  // Written synchronously and cleared on every exit path, the same shape
  // app/clubs/index.tsx uses for runBookingAction: `busy` state alone is
  // read from the render closure, so a guard written as `if (busy) return`
  // is blind to a second tap landing before React has re-rendered with the
  // disabled button -- this repo has shipped that exact bug five times.
  const gameModeBusyRef = useRef(false);
  const advancedBusyRef = useRef(false);
  const coverBusyRef = useRef(false);

  /**
   * `background` is a reload after a change: a failure there keeps the
   * screen as it is rather than replacing it with the error state, and
   * resolves `false` so the caller can say so. A load superseded by a newer
   * one resolves `true` -- the newer one owns the outcome.
   */
  const fetchAll = useCallback(
    async (background: boolean): Promise<boolean> => {
      if (!id || !userId) return true;
      const seq = ++loadSeq.current;
      const [club, roles, link] = await Promise.all([
        fetchClub(id),
        fetchMyRoles(userId),
        fetchGroupLinkSettings(id),
      ]);
      if (seq !== loadSeq.current) return true;
      if (!club || !roles) {
        if (!background) setState({ status: 'failed' });
        return false;
      }
      // Only fetched while the Cover controls are shown (SHOW_COVER).
      const coverUrl = SHOW_COVER && club.cover_path ? await getClubCoverUrl(club.cover_path) : null;
      if (seq !== loadSeq.current) return true;
      const role = roles.find((r) => r.club_id === id)?.role ?? null;
      setState({ status: 'ready', club, role, coverUrl, link });
      return true;
    },
    [id, userId],
  );

  useEffect(() => {
    setState({ status: 'loading' });
    void fetchAll(false);
    return () => {
      loadSeq.current += 1;
    };
  }, [fetchAll]);

  function goBack() {
    // Settings is pushed from the hub, so popping returns to the same hub
    // (which reloads on focus). A cold open has nothing to pop.
    if (router.canGoBack()) router.back();
    else router.replace(`/clubs/${id}/games`);
  }

  if (!loading && !session) return <Redirect href="/sign-in" />;

  if (state.status === 'failed') {
    return (
      <Screen scroll contentStyle={styles.container}>
        <CompactHeader
          variant="inset"
          onBack={goBack}
          backLabel="Back to the group"
          kind={null}
          title="Group settings"
        />
        <Text style={styles.body}>Could not load this group.</Text>
        <Button
          variant="secondary"
          big={false}
          accessibilityLabel="Retry"
          onPress={() => {
            setState({ status: 'loading' });
            void fetchAll(false);
          }}
        >
          Retry
        </Button>
      </Screen>
    );
  }

  if (loading || state.status === 'loading') {
    return (
      <Screen center contentStyle={styles.centered}>
        <ActivityIndicator color={colors.accentColor} />
      </Screen>
    );
  }

  const { club, role, coverUrl, link } = state;
  if (!role || !canInvite(role)) return <Redirect href={`/clubs/${id}/games`} />;

  // Functional, and a patch rather than a whole club: a code save or toggle
  // resolving after a cover refetch landed must not write back the club it
  // captured before its await, reverting the new cover.
  const patchClub = (patch: Partial<Club>) =>
    setState((prev) => (prev.status === 'ready' ? { ...prev, club: { ...prev.club, ...patch } } : prev));

  async function runCover(
    kind: 'upload' | 'remove' | 'color',
    action: () => Promise<{ error: string | null } | null>,
  ) {
    if (coverBusyRef.current) return;
    coverBusyRef.current = true;
    setCoverBusy(kind);
    setCoverError(null);
    setRefreshFailed(false);
    try {
      const result = await action();
      // `null`: nothing to do (the picker was cancelled).
      if (!result) return;
      if (result.error) {
        setCoverError(result.error);
        return;
      }
      if (!(await fetchAll(true))) setRefreshFailed(true);
    } finally {
      coverBusyRef.current = false;
      setCoverBusy(null);
    }
  }

  function onUpload() {
    void runCover('upload', async () => {
      const picked = await pickImages('library', 0);
      const image = picked?.[0];
      if (!image) return null;
      return uploadClubCover(club.id, image);
    });
  }

  function onRemove() {
    void runCover('remove', () => removeClubCover(club.id));
  }

  function onPickColor(color: CoverColor) {
    if (color === club.cover_color) return;
    void runCover('color', () => setClubCoverColor(club.id, color));
  }

  async function onToggleDefaultGameMode(nextInviteOnly: boolean) {
    if (gameModeBusyRef.current) return;
    gameModeBusyRef.current = true;
    try {
      if (!club) return;
      setError(null);
      const nextMode = nextInviteOnly ? 'invite_only' : 'open_play';
      const { error: toggleError } = await setDefaultGameMode(club.id, nextMode);
      if (toggleError) {
        setError(toggleError);
        return;
      }
      patchClub({ default_game_mode: nextMode });
    } finally {
      gameModeBusyRef.current = false;
    }
  }

  async function onTogglePuzzle(next: boolean) {
    if (!club) return;
    setError(null);
    const { error: toggleError } = await setPuzzleEnabled(club.id, next);
    if (toggleError) {
      setError(toggleError);
      return;
    }
    patchClub({ puzzle_enabled: next });
  }

  async function onToggleRecaps(next: boolean) {
    if (!club) return;
    setError(null);
    const { error: toggleError } = await setRecapsEnabled(club.id, next);
    if (toggleError) {
      setError(toggleError);
      return;
    }
    patchClub({ recaps_enabled: next });
  }

  async function onToggleHostsRotate(next: boolean) {
    if (!club) return;
    setError(null);
    const { error: toggleError } = await setHostsRotate(club.id, next);
    if (toggleError) {
      setError(toggleError);
      return;
    }
    patchClub({ hosts_rotate: next });
  }

  async function onToggleAdvanced(next: boolean) {
    if (advancedBusyRef.current) return;
    advancedBusyRef.current = true;
    try {
      setError(null);
      const { error: toggleError } = await setClubAdvanced(club.id, next);
      if (toggleError) {
        setError(toggleError);
        return;
      }
      patchClub({ advanced_enabled: next });
    } finally {
      advancedBusyRef.current = false;
    }
  }

  const hasPhoto = club.cover_path !== null;
  const busy = coverBusy !== null;

  return (
    <Screen scroll contentStyle={styles.container}>
      <CompactHeader
        variant="inset"
        onBack={goBack}
        backLabel="Back to the group"
        kind="club"
        clubId={club.id}
        avatarTestID="thread-avatar-club-tile"
        title="Group settings"
        subtitle={club.name}
      />

      {SHOW_COVER ? (
      <View style={styles.section}>
        <Text style={styles.sectionTitle} accessibilityRole="header">
          Cover
        </Text>
        <ClubCover
          coverUrl={coverUrl}
          coverColor={club.cover_color}
          style={styles.preview}
          testID="settings-cover-color"
          testIDPrefix="settings"
        />
        <View style={styles.coverButtons}>
          <Button
            variant="secondary"
            big={false}
            onPress={onUpload}
            disabled={busy}
            accessibilityLabel={hasPhoto ? 'Replace photo' : 'Upload photo'}
          >
            {hasPhoto ? 'Replace photo' : 'Upload photo'}
          </Button>
          {hasPhoto ? (
            <Button
              variant="ghost"
              big={false}
              onPress={onRemove}
              disabled={busy}
              accessibilityLabel="Remove photo"
            >
              Remove photo
            </Button>
          ) : null}
        </View>
        {coverBusy === 'upload' ? <Text style={styles.help}>Uploading…</Text> : null}
        <View style={styles.swatches} accessibilityRole="radiogroup" accessibilityLabel="Cover colour">
          {COVER_COLORS.map((c) => {
            const selected = club.cover_color === c.key;
            return (
              <Pressable
                key={c.key}
                onPress={() => onPickColor(c.key)}
                disabled={busy}
                accessibilityRole="radio"
                accessibilityLabel={c.label}
                aria-checked={selected}
                style={[styles.swatchTarget, selected && styles.swatchSelected]}
              >
                <View style={[styles.swatch, { backgroundColor: c.value }]} />
              </Pressable>
            );
          })}
        </View>
        {refreshFailed ? (
          <Text style={styles.help}>Saved, but the preview could not be refreshed.</Text>
        ) : null}
        {coverError ? <ErrorBanner message={coverError} /> : null}
      </View>
      ) : null}

      {link ? (
        <InviteLinkSection
          clubId={club.id}
          clubName={club.name}
          link={link}
          onChange={(patch) =>
            setState((prev) =>
              prev.status === 'ready' && prev.link
                ? { ...prev, link: { ...prev.link, ...patch } }
                : prev,
            )
          }
        />
      ) : null}

      <ThemeSettingsSection clubId={club.id} />

      <View style={styles.section}>
        <View style={styles.codeRow}>
          <Text style={styles.codeText}>{`Group code: ${club.code}`}</Text>
          {codeDraft === null ? (
            <Button
              variant="ghost"
              big={false}
              onPress={() => {
                setCodeDraft(club.code);
                setCodeError(null);
              }}
              accessibilityLabel="Change group code"
            >
              Change
            </Button>
          ) : null}
        </View>
        {codeDraft !== null ? (
          <View style={styles.codeEdit}>
            <ClubCodeField
              label="New group code"
              value={codeDraft}
              onChangeText={setCodeDraft}
              error={codeError}
            />
            <Button
              disabled={codeSaving}
              onPress={async () => {
                setCodeSaving(true);
                const { code, error: saveError } = await setClubCode(club.id, codeDraft);
                setCodeSaving(false);
                if (saveError || !code) {
                  setCodeError(saveError);
                  return;
                }
                patchClub({ code });
                setCodeDraft(null);
              }}
              accessibilityLabel="Save code"
            >
              Save code
            </Button>
            <Button
              variant="ghost"
              big={false}
              onPress={() => setCodeDraft(null)}
              accessibilityLabel="Cancel"
            >
              Cancel
            </Button>
          </View>
        ) : null}
      </View>

      <View style={styles.gameModeRow}>
        <Text style={styles.help}>New games default to invite-only</Text>
        <Toggle
          value={club.default_game_mode === 'invite_only'}
          onValueChange={onToggleDefaultGameMode}
          accessibilityLabel="New games default to invite-only"
        />
      </View>

      <View style={styles.gameModeRow}>
        <Text style={styles.help}>Show a warm-up puzzle on game pages</Text>
        <Toggle
          value={club.puzzle_enabled !== false}
          onValueChange={onTogglePuzzle}
          accessibilityLabel="Show a warm-up puzzle on game pages"
        />
      </View>

      <View style={styles.gameModeRow}>
        <View style={styles.flex}>
          <Text style={styles.codeText}>Game recaps</Text>
          <Text style={styles.help}>
            The morning after each game, players see who won and what's next.
          </Text>
        </View>
        <Toggle
          value={club.recaps_enabled !== false}
          onValueChange={onToggleRecaps}
          accessibilityLabel="Game recaps"
        />
      </View>

      <View style={styles.gameModeRow}>
        <Text style={styles.help}>Hosts rotate</Text>
        <Toggle
          value={club.hosts_rotate === true}
          onValueChange={onToggleHostsRotate}
          accessibilityLabel="Hosts rotate"
        />
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle} accessibilityRole="header">
          Advanced
        </Text>
        <View style={styles.gameModeRow}>
          <Text style={[styles.help, styles.flex]}>
            Tools for bigger groups: table levels, open seating, a door list, cost to play,
            venues and the leaderboard
          </Text>
          <Toggle
            value={club.advanced_enabled}
            onValueChange={onToggleAdvanced}
            accessibilityLabel="Tools for bigger groups"
          />
        </View>
        {club.advanced_enabled ? (
          <>
            <Button
              variant="secondary"
              onPress={() => router.push(`/clubs/${id}/venues`)}
              accessibilityLabel="Venues"
            >
              Venues
            </Button>
            <Button
              variant="secondary"
              onPress={() => router.push(`/clubs/${id}/import`)}
              accessibilityLabel="Import a roster from a spreadsheet"
            >
              Import a roster
            </Button>
          </>
        ) : null}
      </View>

      {error ? <ErrorBanner message={error} /> : null}
    </Screen>
  );
}

/**
 * The group's join link, /j/<token> (pivot batch 3): share or copy it, ask
 * to approve new people, turn it off or replace it, and the area shown on
 * the join page. Reset and on/off are the same RPCs a Mahj Night uses.
 */
function InviteLinkSection({
  clubId,
  clubName,
  link,
  onChange,
}: {
  clubId: string;
  clubName: string;
  link: GroupLinkSettings;
  onChange: (patch: Partial<GroupLinkSettings>) => void;
}) {
  const [note, setNote] = useState<string | null>(null);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [areaDraft, setAreaDraft] = useState(link.area);
  const [areaSaving, setAreaSaving] = useState(false);
  // Synchronous double-tap guard, as for the toggles above.
  const busyRef = useRef(false);

  async function run(action: () => Promise<boolean>, failure: string) {
    if (busyRef.current) return;
    busyRef.current = true;
    setLinkError(null);
    try {
      if (!(await action())) setLinkError(failure);
    } finally {
      busyRef.current = false;
    }
  }

  async function onShare() {
    const result = await shareGroupLink(clubName, link.link_token);
    setNote(
      result === 'copied'
        ? 'Link copied. Paste it into a text.'
        : result === 'failed'
          ? 'Could not share. Try Copy link.'
          : null,
    );
  }

  async function onCopy() {
    const ok = await copyGroupLink(link.link_token);
    setNote(ok ? 'Link copied.' : 'Could not copy the link.');
  }

  function onToggleApproval(next: boolean) {
    void run(async () => {
      const ok = await setLinkRequiresApproval(clubId, next);
      if (ok) onChange({ link_requires_approval: next });
      return ok;
    }, 'Could not change that setting. Try again.');
  }

  function onToggleEnabled() {
    const next = !link.link_enabled;
    void run(async () => {
      const ok = await setNightLinkEnabled(clubId, next);
      if (ok) onChange({ link_enabled: next });
      return ok;
    }, 'Could not change the link. Try again.');
  }

  function onReset() {
    void run(async () => {
      const fresh = await resetNightLink(clubId);
      setConfirmReset(false);
      if (fresh) {
        onChange({ link_token: fresh });
        setNote('New link ready. The old one no longer works.');
      }
      return !!fresh;
    }, 'Could not reset the link. Try again.');
  }

  async function onSaveArea() {
    if (busyRef.current) return;
    setAreaSaving(true);
    await run(async () => {
      const ok = await setClubArea(clubId, areaDraft);
      if (ok) {
        const saved = areaDraft.trim();
        setAreaDraft(saved);
        onChange({ area: saved });
      }
      return ok;
    }, 'Could not save the area. Try again.');
    setAreaSaving(false);
  }

  const areaChanged = areaDraft.trim() !== link.area;

  return (
    <View style={styles.section} testID="invite-link-settings">
      <Text style={styles.sectionTitle} accessibilityRole="header">
        Invite link
      </Text>
      <Text style={styles.help}>
        {!link.link_enabled
          ? 'The link is off. Nobody can join with it until you turn it back on.'
          : link.link_requires_approval
            ? "Anyone with this link can ask to join. You'll see their request in Members."
            : 'Anyone with this link can join the group.'}
      </Text>
      {link.link_enabled ? (
        <View style={styles.coverButtons}>
          <Button variant="secondary" big={false} onPress={onShare} accessibilityLabel="Share link">
            Share link
          </Button>
          <Button variant="secondary" big={false} onPress={onCopy} accessibilityLabel="Copy link">
            Copy link
          </Button>
        </View>
      ) : null}
      {note ? (
        <Text style={styles.help} accessibilityLiveRegion="polite">
          {note}
        </Text>
      ) : null}
      <View style={styles.gameModeRow}>
        <Text style={[styles.help, styles.flex]}>Ask me before people join</Text>
        <Toggle
          value={link.link_requires_approval}
          onValueChange={onToggleApproval}
          accessibilityLabel="Ask me before people join"
        />
      </View>
      <View style={styles.coverButtons}>
        <Button
          variant="ghost"
          big={false}
          onPress={onToggleEnabled}
          accessibilityLabel={link.link_enabled ? 'Turn off link' : 'Turn link back on'}
        >
          {link.link_enabled ? 'Turn off link' : 'Turn link back on'}
        </Button>
        <Button
          variant="ghost"
          big={false}
          onPress={() => setConfirmReset(true)}
          accessibilityLabel="Reset link"
        >
          Reset link
        </Button>
      </View>
      <TextField
        label="Area (optional)"
        value={areaDraft}
        onChangeText={setAreaDraft}
        placeholder="e.g. Suwanee"
        maxLength={AREA_MAX}
        accessibilityLabel="Area"
      />
      <Text style={styles.help}>Shown on the invite page so people know where you play.</Text>
      {areaChanged ? (
        <Button
          variant="secondary"
          big={false}
          onPress={onSaveArea}
          disabled={areaSaving}
          loading={areaSaving}
          accessibilityLabel="Save area"
        >
          Save area
        </Button>
      ) : null}
      {linkError ? <ErrorBanner message={linkError} /> : null}
      {confirmReset ? (
        <ConfirmSheet
          title="Reset the link?"
          body="The old link stops working. Everyone already in the group stays in, but you'll need to send the new link again."
          confirmLabel="Reset link"
          cancelLabel="Keep this link"
          onConfirm={onReset}
          onCancel={() => setConfirmReset(false)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { padding: space[6], gap: space[4] },
  centered: { alignItems: 'center' },
  section: { gap: space[3] },
  sectionTitle: { fontFamily: type.bodyBold, fontSize: type.size.body, color: colors.text },
  body: { fontFamily: type.bodyRegular, fontSize: type.size.body, color: colors.text },
  help: {
    fontFamily: type.bodyRegular,
    fontSize: type.size.helper,
    color: colors.textMuted,
    lineHeight: 24,
  },
  preview: { width: '100%', height: 120, borderRadius: radius.md, overflow: 'hidden' },
  coverButtons: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  // A 44pt round target with the colour drawn inside it; the selected one
  // gets a 2px accent ring around the colour.
  swatchTarget: {
    width: 44,
    height: 44,
    borderRadius: radius.pill,
    borderWidth: 2,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  swatchSelected: { borderColor: colors.accent[600] },
  swatch: { width: 34, height: 34, borderRadius: radius.pill },
  gameModeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space[3],
  },
  codeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  codeText: { fontFamily: type.bodySemiBold, fontSize: 16, color: colors.text },
  codeEdit: { gap: 8 },
  flex: { flex: 1 },
});
