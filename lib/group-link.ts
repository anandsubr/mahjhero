import { Platform, Share } from 'react-native';
import { supabase } from './supabase';
import { appOrigin } from './mahj-nights';

/**
 * A group's join link, /j/<token> (pivot batch 3). Anyone holding the link
 * sees a short preview through the `group-link` edge function (no account
 * needed); joining is a signed-in RPC. With "Ask me before people join" on,
 * a join is a request the host approves from the Members tab.
 *
 * See "Group join link" in
 * supabase/migrations/20261130100000_batch3_conversion.sql.
 */

export type GroupLinkPreview = {
  name: string;
  host_first_name: string;
  rhythm: string;
  area: string;
  member_count: number;
  requires_approval: boolean;
};

export type JoinResult =
  | { status: 'active'; clubId: string; already: boolean }
  | { status: 'pending'; clubId: string; already: boolean }
  | { status: 'error'; error: 'not_found' | 'removed_member' | 'failed' };

/** What an organizer needs to show and manage the link in Group settings. */
export type GroupLinkSettings = {
  link_token: string;
  link_enabled: boolean;
  link_requires_approval: boolean;
  area: string;
};

export type JoinRequest = {
  profile_id: string;
  display_name: string;
  requested_at: string;
};

export const AREA_MAX = 40;

// ---------------------------------------------------------------------------
// The join page
// ---------------------------------------------------------------------------

export async function fetchGroupLinkPreview(
  token: string,
): Promise<{ group: GroupLinkPreview | null; error: 'not_found' | 'failed' | null }> {
  const query = new URLSearchParams({ token });
  const { data, error } = await supabase.functions.invoke(`group-link?${query.toString()}`, {
    method: 'GET',
  });
  if (error) {
    const status = (error as { context?: { status?: number } }).context?.status;
    if (status === 404) return { group: null, error: 'not_found' };
    console.error('fetchGroupLinkPreview failed', error);
    return { group: null, error: 'failed' };
  }
  const group = (data as { group?: GroupLinkPreview } | null)?.group ?? null;
  if (!group) return { group: null, error: 'not_found' };
  return { group, error: null };
}

export async function joinGroupByLink(token: string): Promise<JoinResult> {
  const { data, error } = await supabase.rpc('join_group_by_link', { token });
  if (error) {
    const message = error.message ?? '';
    if (message.includes('removed_member')) return { status: 'error', error: 'removed_member' };
    if (message.includes('not_found')) return { status: 'error', error: 'not_found' };
    console.error('joinGroupByLink failed', error);
    return { status: 'error', error: 'failed' };
  }
  const result = data as { club_id: string; status: string; already: boolean } | null;
  if (!result?.club_id || (result.status !== 'active' && result.status !== 'pending')) {
    console.error('joinGroupByLink: unexpected result', data);
    return { status: 'error', error: 'failed' };
  }
  const already = result.already === true;
  return result.status === 'active'
    ? { status: 'active', clubId: result.club_id, already }
    : { status: 'pending', clubId: result.club_id, already };
}

// ---------------------------------------------------------------------------
// Links and sharing
// ---------------------------------------------------------------------------

export function groupJoinUrl(token: string): string {
  return `${appOrigin()}/j/${encodeURIComponent(token)}`;
}

export function groupShareMessage(name: string, url: string): string {
  return `Join ${name} on MahjHero: ${url}`;
}

export async function copyGroupLink(token: string): Promise<boolean> {
  try {
    if (Platform.OS === 'web') {
      await navigator.clipboard.writeText(groupJoinUrl(token));
      return true;
    }
    // No clipboard module in the native build; the share sheet has Copy.
    await Share.share({ message: groupJoinUrl(token) });
    return true;
  } catch (cause) {
    console.error('copyGroupLink failed', cause);
    return false;
  }
}

/** Native share sheet; on web, the Web Share API where there is one, else copy. */
export async function shareGroupLink(
  name: string,
  token: string,
): Promise<'shared' | 'copied' | 'failed'> {
  const url = groupJoinUrl(token);
  const message = groupShareMessage(name, url);
  try {
    if (Platform.OS === 'web') {
      const nav = navigator as Navigator & { share?: (d: ShareData) => Promise<void> };
      if (typeof nav.share === 'function') {
        await nav.share({ title: name, text: `Join ${name} on MahjHero.`, url });
        return 'shared';
      }
      await navigator.clipboard.writeText(message);
      return 'copied';
    }
    await Share.share({ message, url });
    return 'shared';
  } catch (cause) {
    if ((cause as { name?: string })?.name === 'AbortError') return 'failed';
    console.error('shareGroupLink failed', cause);
    return 'failed';
  }
}

// ---------------------------------------------------------------------------
// Organizer settings
// ---------------------------------------------------------------------------

/** Any member can read these columns; only organizers can change them (RPCs below). */
export async function fetchGroupLinkSettings(clubId: string): Promise<GroupLinkSettings | null> {
  try {
    const { data, error } = await supabase
      .from('clubs')
      .select('link_token, link_enabled, link_requires_approval, area')
      .eq('id', clubId)
      .single();
    if (error) {
      console.error('fetchGroupLinkSettings failed', error);
      return null;
    }
    const row = data as Partial<GroupLinkSettings> | null;
    if (!row?.link_token) return null;
    return {
      link_token: row.link_token,
      link_enabled: row.link_enabled !== false,
      link_requires_approval: row.link_requires_approval === true,
      area: row.area ?? '',
    };
  } catch (cause) {
    console.error('fetchGroupLinkSettings failed', cause);
    return null;
  }
}

export async function setClubArea(clubId: string, area: string): Promise<boolean> {
  const { error } = await supabase.rpc('set_club_area', {
    target_club: clubId,
    area_label: area.trim().slice(0, AREA_MAX),
  });
  if (error) {
    console.error('setClubArea failed', error);
    return false;
  }
  return true;
}

export async function setLinkRequiresApproval(clubId: string, required: boolean): Promise<boolean> {
  const { error } = await supabase.rpc('set_club_link_requires_approval', {
    target_club: clubId,
    required,
  });
  if (error) {
    console.error('setLinkRequiresApproval failed', error);
    return false;
  }
  return true;
}

// ---------------------------------------------------------------------------
// Join requests (organizers)
// ---------------------------------------------------------------------------

export async function fetchJoinRequests(clubId: string): Promise<JoinRequest[] | null> {
  const { data, error } = await supabase.rpc('pending_join_requests', { target_club: clubId });
  if (error) {
    console.error('fetchJoinRequests failed', error);
    return null;
  }
  return (data ?? []) as JoinRequest[];
}

export async function answerJoinRequest(
  clubId: string,
  memberId: string,
  approve: boolean,
): Promise<boolean> {
  const { error } = await supabase.rpc('answer_join_request', {
    target_club: clubId,
    member: memberId,
    approve,
  });
  if (error) {
    console.error('answerJoinRequest failed', error);
    return false;
  }
  return true;
}

export const approveJoinRequest = (clubId: string, memberId: string) =>
  answerJoinRequest(clubId, memberId, true);
export const declineJoinRequest = (clubId: string, memberId: string) =>
  answerJoinRequest(clubId, memberId, false);
