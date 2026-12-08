import type { CoverColor } from './club-hub';
import { GENERIC_ERROR } from './constants';
import type { SkillLevel } from './profile';
import { supabase } from './supabase';

export type ClubRole = 'host' | 'co_organizer' | 'member';
export type ClubVisibility = 'public' | 'private';
export type GameMode = 'open_play' | 'invite_only';

export type Club = {
  id: string;
  name: string;
  slug: string;
  rhythm: string;
  visibility: ClubVisibility;
  timezone: string;
  default_game_mode: GameMode;
  code: string;
  cover_path: string | null;
  cover_color: CoverColor;
  /**
   * Group settings -> Advanced. Only decides what the app shows: the
   * club-scale controls (co-hosts, table levels, open seating, door list,
   * cost to play, minimum spend, venues, the leaderboard).
   */
  advanced_enabled: boolean;
  /** Tonight's warm-up puzzle on this group's games (batch 4a). */
  puzzle_enabled?: boolean;
  /** The morning-after game recap (batch 4c-1). */
  recaps_enabled?: boolean;
  /** Members take turns hosting (batch 4b-1). */
  hosts_rotate?: boolean;
  /** The group's theme (batch 4a): its art band on the hub and game screens. */
  theme_id?: string | null;
};

export type ClubMember = {
  profile_id: string;
  role: ClubRole;
  display_name: string;
  skill_level: SkillLevel | null;
};

/**
 * An invite that has been sent but not yet redeemed. Distinct from
 * `ClubMember`: nobody is behind it yet, so there is no profile id and the
 * email may be all the club knows about them.
 */
export type ClubInvite = {
  id: string;
  email: string;
  display_name: string | null;
  skill_level: SkillLevel | null;
  declined_at: string | null;
};

export type RosterRow = {
  display_name: string;
  email: string;
  skill_level: SkillLevel | null;
};

export type RosterError = { row: number; message: string };

const CLUB_COLUMNS =
  'id, name, slug, rhythm, visibility, timezone, default_game_mode, code, cover_path, cover_color, advanced_enabled, puzzle_enabled, recaps_enabled, theme_id, hosts_rotate';
const INVITE_COLUMNS = 'id, email, display_name, skill_level, declined_at';
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SKILL_LEVELS: SkillLevel[] = ['beginner', 'intermediate', 'advanced'];

/**
 * Refused rather than truncated, so a host who pastes the wrong thing is told
 * so instead of quietly importing a prefix of it. The number is a guard
 * against a single unbounded INSERT, not a product limit — a real club roster
 * is tens of people, and a paste in the thousands is a mistake.
 */
export const MAX_ROSTER_ROWS = 500;

/**
 * Client-side precheck only — "does this name have at least one letter or
 * number" — not the URL a club actually lives at. The stored slug is
 * generated server-side in `create_club` with a different punctuation rule
 * (it turns punctuation into '-' rather than stripping it) plus a random
 * suffix, so for "Nana's Tiles!" this returns "nanas-tiles" while the row
 * that gets created has a slug like "nana-s-tiles-<hash>". Harmless for
 * `createClub`'s emptiness check, its only caller, but do not use this to
 * predict or display a club's real URL.
 *
 * Punctuation like apostrophes is stripped outright rather than turned into a
 * separator ("Nana's Tiles" -> "nanas-tiles", not "nana-s-tiles"); whitespace
 * and existing hyphens are what collapse into a single '-'.
 */
export function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/[\s-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Only hosts and co-organizers may invite. Plain members may not. */
export function canInvite(role: ClubRole): boolean {
  return role === 'host' || role === 'co_organizer';
}

/**
 * Only hosts and co-organizers may flip a post's Announcement toggle — the
 * UI-side mirror of `assert_club_organizer`, which `post_message` calls
 * before honouring `p_announce` and refuses with a 42501 otherwise.
 *
 * Computes the same thing `canInvite` does today, on purpose kept as its
 * own export rather than reused: inviting and announcing are different
 * permissions that happen to coincide for every role this app has right
 * now. Collapsing them into one boolean would read fine until the day one
 * of them changes without the other, at which point whichever call site
 * kept sharing the wrong predicate breaks silently.
 */
export function canAnnounce(role: ClubRole): boolean {
  return role === 'host' || role === 'co_organizer';
}

/**
 * The club-level default new games are created with. Goes through the
 * set_default_game_mode RPC (host-or-co-organizer, same test canInvite
 * mirrors) rather than a direct table UPDATE — see that migration's own
 * comment for why clubs_update_host (host-only) is not reused here.
 */
export async function setDefaultGameMode(
  clubId: string,
  mode: GameMode,
): Promise<{ error: string | null }> {
  try {
    const { error } = await supabase.rpc('set_default_game_mode', {
      target_club: clubId,
      new_mode: mode,
    });
    if (error) {
      console.error('setDefaultGameMode failed', error);
      return { error: GENERIC_ERROR };
    }
    return { error: null };
  } catch (cause) {
    console.error('setDefaultGameMode failed', cause);
    return { error: GENERIC_ERROR };
  }
}

/** Organizer-only (set_club_recaps_enabled). Never rejects. */
export async function setRecapsEnabled(
  clubId: string,
  enabled: boolean,
): Promise<{ error: string | null }> {
  try {
    const { error } = await supabase.rpc('set_club_recaps_enabled', {
      target_club: clubId,
      enabled,
    });
    if (error) {
      console.error('setRecapsEnabled failed', error);
      return { error: GENERIC_ERROR };
    }
    return { error: null };
  } catch (cause) {
    console.error('setRecapsEnabled failed', cause);
    return { error: GENERIC_ERROR };
  }
}

/**
 * Turns Group settings -> Advanced on or off. Host or co-host, through the
 * set_club_advanced RPC; a direct UPDATE of the column is refused.
 */
export async function setClubAdvanced(
  clubId: string,
  enabled: boolean,
): Promise<{ error: string | null }> {
  try {
    const { error } = await supabase.rpc('set_club_advanced', {
      target_club: clubId,
      enabled,
    });
    if (error) {
      console.error('setClubAdvanced failed', error);
      return { error: GENERIC_ERROR };
    }
    return { error: null };
  } catch (cause) {
    console.error('setClubAdvanced failed', cause);
    return { error: GENERIC_ERROR };
  }
}

/**
 * Splits one CSV line into cells, honouring quoted fields.
 *
 * `line.split(',')` was wrong for the actual input this screen exists to
 * accept. Google Sheets and Excel quote any field containing a comma, and
 * `"Last, First"` is the single most common way a roster spreadsheet stores a
 * name — so every affected row parsed one cell short, the email landed in the
 * wrong column, and the host was told their file was broken when it was the
 * parser that was. A `""` pair inside a quoted field is an escaped quote.
 *
 * Deliberately not a CSV dependency: this grammar is a dozen lines and fully
 * specified, while a package here is another install to keep working across
 * web, iOS and Android.
 *
 * The one part of RFC 4180 this does not implement is a newline *inside* a
 * quoted field, because `parseRoster` splits on newlines before calling this.
 * A name or email never contains one, and supporting it would mean a
 * character-level parser over the whole document for no case that occurs.
 */
function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let cell = '';
  let quoted = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (quoted) {
      if (ch !== '"') {
        cell += ch;
      } else if (line[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else {
        quoted = false;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === ',') {
      cells.push(cell);
      cell = '';
    } else {
      cell += ch;
    }
  }

  cells.push(cell);
  return cells;
}

/**
 * Parses a roster CSV into rows plus per-row errors.
 *
 * Returns errors rather than throwing, and never silently drops a row: a host
 * who imports forty members and receives thirty-four has no way to find the
 * missing six. Row numbers are 1-based and count the header, so they match
 * what a spreadsheet shows.
 */
export function parseRoster(csv: string): { rows: RosterRow[]; errors: RosterError[] } {
  const lines = csv.split(/\r?\n/).filter((line) => line.trim().length > 0);
  if (lines.length === 0) {
    return { rows: [], errors: [{ row: 0, message: 'The file is empty' }] };
  }

  // Before parsing, not after: the point is to never build the array at all.
  if (lines.length - 1 > MAX_ROSTER_ROWS) {
    return {
      rows: [],
      errors: [
        {
          row: 0,
          message:
            `That is ${lines.length - 1} rows. Import at most ` +
            `${MAX_ROSTER_ROWS} people at a time.`,
        },
      ],
    };
  }

  const header = splitCsvLine(lines[0]).map((h) => h.trim().toLowerCase());
  const emailIdx = header.indexOf('email');
  const nameIdx = header.indexOf('name');
  const skillIdx = header.indexOf('skill');

  if (emailIdx === -1) {
    return {
      rows: [],
      errors: [{ row: 1, message: 'No email column found in the header row' }],
    };
  }

  const rows: RosterRow[] = [];
  const errors: RosterError[] = [];

  for (let i = 1; i < lines.length; i += 1) {
    const cells = splitCsvLine(lines[i]).map((c) => c.trim());
    const email = cells[emailIdx] ?? '';

    if (!EMAIL_PATTERN.test(email)) {
      errors.push({ row: i + 1, message: 'Not a valid email address' });
      continue;
    }

    const rawSkill = skillIdx === -1 ? '' : (cells[skillIdx] ?? '').toLowerCase();
    const skill = SKILL_LEVELS.find((s) => s === rawSkill) ?? null;

    rows.push({
      display_name: nameIdx === -1 ? '' : (cells[nameIdx] ?? ''),
      email,
      skill_level: skill,
    });
  }

  return { rows, errors };
}

/**
 * Every function below never rejects. They catch internally, log the original
 * cause for diagnosis, and report failure through `{ error }` — the screens
 * await them directly and an escaping rejection would strand the member with
 * a spinner and no message.
 */

export async function fetchMyClubs(): Promise<Club[] | null> {
  try {
    const { data, error } = await supabase
      .from('clubs')
      .select(CLUB_COLUMNS)
      // A Mahj Night's hidden group (kind 'event') is never listed as a
      // group; Home shows it under Your Mahj Nights instead (pivot batch 2).
      .eq('kind', 'group')
      .order('name');

    if (error) {
      console.error('fetchMyClubs failed', error);
      return null;
    }
    return data as Club[];
  } catch (cause) {
    console.error('fetchMyClubs failed', cause);
    return null;
  }
}

export async function fetchClub(clubId: string): Promise<Club | null> {
  try {
    const { data, error } = await supabase
      .from('clubs')
      .select(CLUB_COLUMNS)
      .eq('id', clubId)
      .single();

    if (error) {
      console.error('fetchClub failed', error);
      return null;
    }
    return data as Club;
  } catch (cause) {
    console.error('fetchClub failed', cause);
    return null;
  }
}

/**
 * The viewer's own role in every club they belong to — cheap and narrow on
 * purpose. `fetchRoster` returns the whole membership list and exists for
 * screens that need everyone; the dashboard (`app/clubs/index.tsx`) is the
 * first screen that needs only "am I an organizer here", for every club at
 * once, without the roster at all.
 *
 * `club_members_select_member`'s existing policy (`is_club_member(club_id)`,
 * 20260822033527_create_clubs.sql) already permits a member reading their
 * own row — this is a plain select, no new grant and no new policy.
 */
export async function fetchMyRoles(
  userId: string,
): Promise<{ club_id: string; role: ClubRole }[] | null> {
  try {
    const { data, error } = await supabase
      .from('club_members')
      .select('club_id, role')
      .eq('profile_id', userId)
      .eq('status', 'active')
      .order('club_id');

    if (error) {
      console.error('fetchMyRoles failed', error);
      return null;
    }
    return (data ?? []) as { club_id: string; role: ClubRole }[];
  } catch (cause) {
    console.error('fetchMyRoles failed', cause);
    return null;
  }
}

/**
 * Reads the roster through the `club_roster` security definer function rather
 * than selecting `club_members` with an embedded `profiles(...)` join.
 *
 * The join worked because the `profiles` select policy had been widened to
 * "own row OR any co-member's row" — but a policy is per-row and cannot be
 * per-column, so that let a co-member read the *whole* profile: quiet hours,
 * notification channel, timezone. Anyone in your club learned what hours you
 * sleep. Column-level grants cannot fix it either; grants are per-role, and
 * `authenticated` is both the self-reader and the co-member reader.
 *
 * So `profiles` is self-only again, and the four columns a roster actually
 * needs are named in the function's return type — where widening them is a
 * deliberate edit rather than the default for every column anyone adds next.
 */
export async function fetchRoster(clubId: string): Promise<ClubMember[] | null> {
  try {
    const { data, error } = await supabase.rpc('club_roster', {
      target_club: clubId,
    });

    if (error) {
      console.error('fetchRoster failed', error);
      return null;
    }

    return (data ?? []) as ClubMember[];
  } catch (cause) {
    console.error('fetchRoster failed', cause);
    return null;
  }
}

/**
 * Invites that have been sent and not yet redeemed or expired.
 *
 * The club detail screen needs this to tell the truth about who is on the
 * roster. `club_members` rows are only ever written by functions that require
 * `auth.uid()`, so a roster row *always* represents someone who has signed
 * in — meanwhile `importRoster` writes forty rows to `club_invites` that the
 * roster never read, so a host pasting a spreadsheet saw no change at all.
 *
 * `club_invites_select_organizer` limits this to hosts and co-organizers, so
 * a plain member gets an empty list rather than an error — which is the right
 * answer for them: who has been invited but not joined is organizer business.
 */
export async function fetchPendingInvites(
  clubId: string,
): Promise<ClubInvite[] | null> {
  try {
    const { data, error } = await supabase
      .from('club_invites')
      .select(INVITE_COLUMNS)
      .eq('club_id', clubId)
      .is('accepted_at', null)
      .order('created_at');

    if (error) {
      console.error('fetchPendingInvites failed', error);
      return null;
    }
    return (data ?? []) as ClubInvite[];
  } catch (cause) {
    console.error('fetchPendingInvites failed', cause);
    return null;
  }
}

/**
 * Creates the club and seats the caller as its host.
 *
 * Goes through the `create_club` database function rather than two client
 * writes, because there is deliberately no insert policy on `clubs` or
 * `club_members`. The only workable client-side policy for the membership
 * insert — `with check (auth.uid() = profile_id)` — constrains who the row is
 * about and nothing about which club or what role, so anyone holding a club's
 * uuid could insert themselves into it as host. Letting the function decide
 * both means that is not expressible from a client at all.
 *
 * It also makes the two inserts one transaction, so a club can never exist
 * without a host — which would leave it unreachable by every
 * membership-scoped policy and its unique slug squatted permanently.
 *
 * Note there is no `userId` argument: the function reads `auth.uid()` itself,
 * so a caller cannot create a club on someone else's behalf.
 */
const CODE_PATTERN = /^[A-Z0-9]{4,16}$/;
export const CODE_TAKEN = 'That code is taken.';
export const CODE_INVALID = 'Codes are 4–16 letters or numbers.';

/** Uppercase with all whitespace removed — the same normalization the database applies. */
export function normalizeClubCode(raw: string): string {
  return raw.replace(/\s+/g, '').toUpperCase();
}

export function isValidClubCode(code: string): boolean {
  return CODE_PATTERN.test(code);
}

type RpcError = { code?: string; message?: string } | null;

function codeError(error: RpcError): string {
  if (error?.code === '23505') return CODE_TAKEN;
  if (error?.code === '23514' || error?.message === 'invalid_code') return CODE_INVALID;
  if (error?.message === 'rate_limited') return 'Too many tries. Try again in an hour.';
  return GENERIC_ERROR;
}

export async function createClub(
  name: string,
  rhythm: string,
  code?: string,
): Promise<{ clubId: string | null; error: string | null }> {
  const trimmed = name.trim();

  if (trimmed.length === 0) {
    return { clubId: null, error: 'Give the group a name.' };
  }
  if (slugify(trimmed).length === 0) {
    return { clubId: null, error: 'That name needs at least one letter or number.' };
  }
  const normalized = normalizeClubCode(code ?? '');
  if (normalized.length > 0 && !isValidClubCode(normalized)) {
    return { clubId: null, error: CODE_INVALID };
  }

  try {
    const { data, error } = await supabase.rpc('create_club', {
      club_name: trimmed,
      club_rhythm: rhythm.trim(),
      club_code: normalized.length > 0 ? normalized : null,
    });

    // A taken code comes back as a null id rather than an error, so the probe
    // still counts against the attempt budget (see create_club). 23505 stays
    // mapped in codeError as a fallback.
    if (!error && !data && normalized.length > 0) {
      return { clubId: null, error: CODE_TAKEN };
    }
    if (error || !data) {
      console.error('createClub failed', error);
      return { clubId: null, error: codeError(error) };
    }
    return { clubId: data as string, error: null };
  } catch (cause) {
    console.error('createClub failed', cause);
    return { clubId: null, error: GENERIC_ERROR };
  }
}

export async function joinClubByCode(
  raw: string,
): Promise<{ clubId: string | null; alreadyMember: boolean; error: string | null }> {
  try {
    const { data, error } = await supabase.rpc('join_club_by_code', {
      club_code: normalizeClubCode(raw),
    });
    if (error) {
      if (error.message === 'removed_member') {
        return {
          clubId: null,
          alreadyMember: false,
          error: 'You left or were removed from this group. Ask a host to invite you back.',
        };
      }
      console.error('joinClubByCode failed', error);
      return { clubId: null, alreadyMember: false, error: codeError(error) };
    }
    if (!data) {
      return { clubId: null, alreadyMember: false, error: 'No group with that code.' };
    }
    const result = data as { club_id: string; already_member: boolean; pending?: boolean };
    if (result.pending) {
      // The host asks before people join (batch 3): there's nothing to open yet.
      return {
        clubId: null,
        alreadyMember: false,
        error: 'Request sent. A host of this group will let you in.',
      };
    }
    return { clubId: result.club_id, alreadyMember: result.already_member, error: null };
  } catch (cause) {
    console.error('joinClubByCode failed', cause);
    return { clubId: null, alreadyMember: false, error: GENERIC_ERROR };
  }
}

export async function setClubCode(
  clubId: string,
  raw: string,
): Promise<{ code: string | null; error: string | null }> {
  const normalized = normalizeClubCode(raw);
  if (!isValidClubCode(normalized)) return { code: null, error: CODE_INVALID };
  try {
    const { data, error } = await supabase.rpc('set_club_code', {
      target_club: clubId,
      new_code: normalized,
    });
    if (error) {
      console.error('setClubCode failed', error);
      return { code: null, error: codeError(error) };
    }
    // set_club_code returns null (not an error) when another club has the
    // code, so the attempt still counts against the rate limit.
    if (!data) return { code: null, error: CODE_TAKEN };
    return { code: data as string, error: null };
  } catch (cause) {
    console.error('setClubCode failed', cause);
    return { code: null, error: GENERIC_ERROR };
  }
}

/**
 * Now a security-definer RPC, not a plain insert -- `create_club_invite`
 * (see the migration that added it) can give a real "already a member"
 * error, which an RLS WITH CHECK failure never could.
 */
export async function createInvite(
  clubId: string,
  email: string,
  displayName?: string,
  eventId?: string,
): Promise<{ id: string | null; error: string | null }> {
  try {
    const { data, error } = await supabase.rpc('create_club_invite', {
      target_club_id: clubId,
      target_email: email.trim(),
      target_display_name: displayName?.trim() ?? '',
      target_event_id: eventId ?? null,
    });

    if (error) {
      console.error('createInvite failed', error);
      if (error.message.includes('already in this club')) {
        return { id: null, error: 'That person is already in this group.' };
      }
      return { id: null, error: GENERIC_ERROR };
    }
    return { id: data as string, error: null };
  } catch (cause) {
    console.error('createInvite failed', cause);
    return { id: null, error: GENERIC_ERROR };
  }
}

/**
 * Revokes a pending invite. `club_invites_delete_organizer` (20260905000000)
 * scopes this to the deleter's own club, same check as create/select --
 * a host or co-organizer, active, of the invite's club.
 *
 * `.select('id')` after the delete, and a zero-row result treated as failure
 * rather than silent success, the same guard `deleteGreeting` needed: RLS
 * denies a delete it disallows by matching zero rows, not by erroring, so an
 * unchecked delete would report success for an invite it never touched.
 */
export async function deleteInvite(
  inviteId: string,
): Promise<{ error: string | null }> {
  try {
    const { data, error } = await supabase
      .from('club_invites')
      .delete()
      .eq('id', inviteId)
      .select('id');

    if (error) {
      console.error('deleteInvite failed', error);
      return { error: GENERIC_ERROR };
    }
    if (!data || data.length === 0) {
      console.error('deleteInvite affected no rows', inviteId);
      return { error: GENERIC_ERROR };
    }
    return { error: null };
  } catch (cause) {
    console.error('deleteInvite failed', cause);
    return { error: GENERIC_ERROR };
  }
}

export async function acceptClubInvite(
  inviteId: string,
): Promise<{ clubId: string | null; eventId: string | null; error: string | null }> {
  try {
    const { data, error } = await supabase.rpc('accept_club_invite', {
      invite_id: inviteId,
    });

    if (error) {
      console.error('acceptClubInvite failed', error);
      return { clubId: null, eventId: null, error: GENERIC_ERROR };
    }
    if (!data) {
      return {
        clubId: null,
        eventId: null,
        error: 'That invite is no longer valid.',
      };
    }
    const result = data as { club_id: string; event_id: string | null };
    return { clubId: result.club_id, eventId: result.event_id, error: null };
  } catch (cause) {
    console.error('acceptClubInvite failed', cause);
    return { clubId: null, eventId: null, error: GENERIC_ERROR };
  }
}

export async function declineClubInvite(
  inviteId: string,
): Promise<{ error: string | null }> {
  try {
    const { data, error } = await supabase.rpc('decline_club_invite', {
      invite_id: inviteId,
    });
    if (error) {
      console.error('declineClubInvite failed', error);
      return { error: GENERIC_ERROR };
    }
    if (!data) {
      return { error: 'That invite is no longer valid.' };
    }
    return { error: null };
  } catch (cause) {
    console.error('declineClubInvite failed', cause);
    return { error: GENERIC_ERROR };
  }
}

export type PendingInvite = {
  id: string;
  clubId: string;
  clubName: string;
  eventId: string | null;
  eventTitle: string | null;
};

/**
 * Invites addressed to the caller's own authenticated email, across every
 * club -- not scoped to one club id, unlike `fetchPendingInvites` above,
 * because the dashboard (unlike a club's own detail screen) has no single
 * club in view. `fetch_my_pending_invites` is `security definer` for the
 * same reason `acceptClubInvite`'s RPC is: the caller is by definition not
 * yet a member of whichever club invited them, so no membership-scoped
 * policy could let them read it.
 */
export async function fetchMyPendingInvites(): Promise<PendingInvite[] | null> {
  try {
    const { data, error } = await supabase.rpc('fetch_my_pending_invites');
    if (error) {
      console.error('fetchMyPendingInvites failed', error);
      return null;
    }
    return (
      (data ?? []) as {
        id: string;
        club_id: string;
        club_name: string;
        event_id: string | null;
        event_title: string | null;
      }[]
    ).map((row) => ({
      id: row.id,
      clubId: row.club_id,
      clubName: row.club_name,
      eventId: row.event_id,
      eventTitle: row.event_title,
    }));
  } catch (cause) {
    console.error('fetchMyPendingInvites failed', cause);
    return null;
  }
}

/**
 * No longer all-or-nothing. This used to be a single bulk INSERT, where the
 * database guaranteed atomicity for free; direct table INSERT on
 * `club_invites` is revoked as of Task 2, so creation has to go through
 * `create_club_invite`, which is designed around one invite at a time. That
 * forces a loop of individual RPC calls, and a loop can't offer the same
 * atomicity a single statement could -- a connection drop mid-loop, or one
 * row hitting "already a member," leaves a partial result no rollback can
 * undo. So this reports what actually landed rather than claiming a false
 * all-or-nothing guarantee: every row that succeeded is returned, and rows
 * that failed are logged and skipped.
 */
export async function importRoster(
  clubId: string,
  rows: RosterRow[],
): Promise<{
  invites: { id: string; email: string; display_name: string }[];
  error: string | null;
}> {
  // Zero rows is a failure, not a no-op success. Returning
  // `{ invites: [], error: null }` sent the host to `/clubs/<id>?imported=0`
  // — a success redirect for an import that invited nobody.
  if (rows.length === 0) {
    return { invites: [], error: 'There is nobody in that file to invite.' };
  }
  if (rows.length > MAX_ROSTER_ROWS) {
    return {
      invites: [],
      error: `Import at most ${MAX_ROSTER_ROWS} people at a time.`,
    };
  }

  const created: { id: string; email: string; display_name: string }[] = [];
  for (const row of rows) {
    const { data, error } = await supabase.rpc('create_club_invite', {
      target_club_id: clubId,
      target_email: row.email,
      target_display_name: row.display_name,
      target_event_id: null,
    });
    if (error) {
      // All-or-nothing was the old contract when this was one INSERT
      // statement; per-row RPC calls can't offer that same atomicity
      // (a connection drop mid-loop leaves a partial result), so this
      // reports what actually landed rather than claiming a false
      // rollback. `rows` has already passed through parseRoster, so
      // "already a member" is the only per-row failure expected here.
      console.error('importRoster: one row failed', row.email, error);
      continue;
    }
    created.push({ id: data as string, email: row.email, display_name: row.display_name });
  }

  if (created.length === 0) {
    return { invites: [], error: GENERIC_ERROR };
  }
  return { invites: created, error: null };
}

/**
 * Fires the invite email. Deliberately fire-and-forget from the caller's
 * perspective in terms of UX (the invite already exists whether or not
 * this succeeds -- see the design's own accepted trade-off), but the
 * result is still surfaced so a call site can offer "Resend invite email"
 * on a failure rather than claim success it can't back up.
 */
/**
 * Takes only the invite's id -- the edge function looks up the recipient,
 * club name, and display name itself, server-side, using this caller's own
 * session (see supabase/functions/send-club-invite/index.ts). This means
 * every call site that already has an invite id from createInvite/
 * importRoster needs nothing else to trigger the email.
 */
export async function sendClubInviteEmail(
  inviteId: string,
): Promise<{ error: string | null }> {
  try {
    const { error } = await supabase.functions.invoke('send-club-invite', {
      body: { inviteId },
    });
    if (error) {
      console.error('sendClubInviteEmail failed', error);
      return { error: GENERIC_ERROR };
    }
    return { error: null };
  } catch (cause) {
    console.error('sendClubInviteEmail failed', cause);
    return { error: GENERIC_ERROR };
  }
}

/**
 * How many active members a group has, for the line under its name on the
 * group screen ("12 members"). Null on failure.
 */
export async function fetchMemberCount(clubId: string): Promise<number | null> {
  try {
    const { count, error } = await supabase
      .from('club_members')
      .select('id', { count: 'exact', head: true })
      .eq('club_id', clubId)
      .eq('status', 'active');
    if (error) {
      console.error('fetchMemberCount failed', error);
      return null;
    }
    return count ?? 0;
  } catch (cause) {
    console.error('fetchMemberCount failed', cause);
    return null;
  }
}
