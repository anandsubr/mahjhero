import { Linking, Platform } from 'react-native';
import { supabase } from './supabase';
import { appOrigin } from './mahj-nights';

/**
 * The night recap (pivot batch 3): a story-sized image of a Mahj Night for
 * the people who were there, drawn by api/recap/[token].ts from the
 * `night-recap` edge function.
 *
 * An <img> can't send a session, so the image URL carries the viewer's
 * proof: a yes guest's RSVP secret (`r`), or for a signed-in member/host a
 * 1-hour recap key (`k`) from fetchRecapKey.
 */

export type RecapCredential = { secret?: string | null; key?: string | null };

/** `${origin}/api/recap/<token>?r=…` (a secret wins over a key). */
export function recapImageUrl(token: string, cred: RecapCredential): string {
  const query = new URLSearchParams();
  if (cred.secret) query.set('r', cred.secret);
  else if (cred.key) query.set('k', cred.key);
  const qs = query.toString();
  return `${appOrigin()}/api/recap/${encodeURIComponent(token)}${qs ? `?${qs}` : ''}`;
}

/**
 * A short-lived recap key for a signed-in member or host. Null when this
 * account wasn't at the night (403) or on failure. invoke() sends the
 * session's JWT, which the function verifies.
 */
export async function fetchRecapKey(token: string): Promise<string | null> {
  try {
    const { data, error } = await supabase.functions.invoke('night-recap', {
      method: 'POST',
      body: { action: 'key', token },
    });
    if (error) {
      const status = (error as { context?: { status?: number } }).context?.status;
      if (status !== 403) console.error('fetchRecapKey failed', error);
      return null;
    }
    const key = (data as { key?: unknown } | null)?.key;
    return typeof key === 'string' && key ? key : null;
  } catch (cause) {
    console.error('fetchRecapKey failed', cause);
    return null;
  }
}

/**
 * The game recap's share image (batch 4c-1), drawn by
 * api/recap/game/[eventId].ts. Always carries a key for the one game, from
 * fetchGameRecapKey: `${origin}/api/recap/game/<eventId>?k=<key>`.
 */
export function gameRecapImageUrl(eventId: string, key: string): string {
  const query = new URLSearchParams({ k: key });
  return `${appOrigin()}/api/recap/game/${encodeURIComponent(eventId)}?${query.toString()}`;
}

/**
 * A short-lived key for a game recap's image. Null when this account may
 * not see the recap, or it isn't due yet (403), or on failure.
 */
export async function fetchGameRecapKey(eventId: string): Promise<string | null> {
  try {
    const { data, error } = await supabase.functions.invoke('night-recap', {
      method: 'POST',
      body: { action: 'game_key', event: eventId },
    });
    if (error) {
      const status = (error as { context?: { status?: number } }).context?.status;
      if (status !== 403) console.error('fetchGameRecapKey failed', error);
      return null;
    }
    const key = (data as { key?: unknown } | null)?.key;
    return typeof key === 'string' && key ? key : null;
  } catch (cause) {
    console.error('fetchGameRecapKey failed', cause);
    return null;
  }
}

/**
 * The season recap's share image (batch 4c-2), drawn by
 * api/recap/season/[id].ts. Always carries a key for the one snapshot, from
 * fetchSeasonRecapKey: `${origin}/api/recap/season/<id>?k=<key>`.
 */
export function seasonRecapImageUrl(id: string, key: string): string {
  const query = new URLSearchParams({ k: key });
  return `${appOrigin()}/api/recap/season/${encodeURIComponent(id)}?${query.toString()}`;
}

/**
 * A short-lived key for a season recap's image. Null when this account
 * isn't an active member of the group (403), or on failure.
 */
export async function fetchSeasonRecapKey(id: string): Promise<string | null> {
  try {
    const { data, error } = await supabase.functions.invoke('night-recap', {
      method: 'POST',
      body: { action: 'season_key', season: id },
    });
    if (error) {
      const status = (error as { context?: { status?: number } }).context?.status;
      if (status !== 403) console.error('fetchSeasonRecapKey failed', error);
      return null;
    }
    const key = (data as { key?: unknown } | null)?.key;
    return typeof key === 'string' && key ? key : null;
  } catch (cause) {
    console.error('fetchSeasonRecapKey failed', cause);
    return null;
  }
}

const FILE_NAME = 'mahj-night-recap.png';
/** The file name a game recap's image is shared or saved under. */
export const GAME_RECAP_FILE_NAME = 'game-recap.png';
/** The file name a season recap's image is shared or saved under. */
export const SEASON_RECAP_FILE_NAME = 'season-recap.png';

type WebShareNavigator = Navigator & {
  canShare?: (data: { files?: File[] }) => boolean;
};

/**
 * Whether this device can hand the image itself to the share sheet: on web
 * only where navigator.share takes files (phones, mostly). Elsewhere the
 * card offers "Save image" instead. Native has no file module in the build
 * yet, and sharing the image's URL would hand out the guest's own link
 * (or a recap key), so native opens the image to save instead.
 */
export function canShareImage(): boolean {
  if (Platform.OS !== 'web') return false;
  const nav = (globalThis as { navigator?: WebShareNavigator }).navigator;
  if (!nav || typeof nav.share !== 'function' || typeof nav.canShare !== 'function') return false;
  try {
    if (typeof File === 'undefined') return false;
    return nav.canShare({ files: [new File([''], FILE_NAME, { type: 'image/png' })] });
  } catch {
    return false;
  }
}

export type ShareOutcome = 'shared' | 'saved' | 'cancelled' | 'failed';

/**
 * Share a recap image, as `fileName` (a game recap passes
 * GAME_RECAP_FILE_NAME, a season recap SEASON_RECAP_FILE_NAME). On web the image file goes to navigator.share when
 * the browser takes files, else it is downloaded. On native the image opens
 * in the browser to save from there -- never shared as a link, because the
 * URL carries the viewer's own credential.
 */
export async function shareRecap(
  url: string,
  title?: string,
  fileName: string = FILE_NAME,
): Promise<ShareOutcome> {
  if (Platform.OS !== 'web') {
    try {
      await Linking.openURL(url);
      return 'saved';
    } catch {
      return 'failed';
    }
  }

  let blob: Blob;
  try {
    const res = await fetch(url, { credentials: 'omit' });
    if (!res.ok) return 'failed';
    blob = await res.blob();
  } catch {
    return 'failed';
  }

  const nav = (globalThis as { navigator?: WebShareNavigator }).navigator;
  const file = typeof File !== 'undefined' ? new File([blob], fileName, { type: 'image/png' }) : null;
  if (file && nav && typeof nav.share === 'function' && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], title });
      return 'shared';
    } catch (cause) {
      if ((cause as { name?: string })?.name === 'AbortError') return 'cancelled';
      // Fall through to a download.
    }
  }

  try {
    const href = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = href;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(href), 10_000);
    return 'saved';
  } catch {
    return 'failed';
  }
}
