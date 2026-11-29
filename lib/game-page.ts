import { Platform, Share } from 'react-native';
import { supabase } from './supabase';

/**
 * Helpers for the game screen's v3 layout (design drift fixes §2.4): the
 * facts card's Directions link, the header's share button and the seat
 * circles' first names.
 */

/** Where a game is, for the facts card: the address and its town. */
export type VenuePlace = { address: string | null; locality: string | null };

/** The venue's street address and town, or null on failure. */
export async function fetchVenuePlace(venueId: string): Promise<VenuePlace | null> {
  try {
    const { data, error } = await supabase
      .from('venues')
      .select('address_line, locality')
      .eq('id', venueId)
      .maybeSingle();
    if (error || !data) return null;
    const row = data as { address_line: string | null; locality: string | null };
    return { address: blankToNull(row.address_line), locality: blankToNull(row.locality) };
  } catch {
    return null;
  }
}

function blankToNull(value: string | null | undefined): string | null {
  const trimmed = (value ?? '').trim();
  return trimmed ? trimmed : null;
}

/**
 * A maps search for the venue: its address (with the town) when there is
 * one, else its name and town. Google's universal maps URL opens the maps
 * app on a phone and the map in a browser.
 */
export function directionsUrl(venueName: string, place: VenuePlace | null): string | null {
  const parts = place?.address
    ? [place.address, place.locality]
    : [blankToNull(venueName), place?.locality ?? null];
  const query = parts.filter(Boolean).join(', ');
  if (!query) return null;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

/** The facts card's second line under the place: the town, else the night's area. */
export function placeDetail(place: VenuePlace | null, publicArea?: string | null): string | null {
  return place?.locality ?? blankToNull(publicArea);
}

/** "Anand" from "Anand Subramanian"; null and blank stay as they are. */
export function firstName(name: string | null | undefined): string | null {
  const trimmed = (name ?? '').trim();
  if (!trimmed) return null;
  return trimmed.split(/\s+/)[0];
}

/** The header's share: the game's link with its name. Never throws. */
export async function shareGame(title: string, url: string): Promise<'shared' | 'copied' | 'failed'> {
  const message = `${title} on MahjHero: ${url}`;
  try {
    if (Platform.OS === 'web') {
      await navigator.clipboard.writeText(message);
      return 'copied';
    }
    await Share.share({ message });
    return 'shared';
  } catch (cause) {
    console.error('shareGame failed', cause);
    return 'failed';
  }
}
