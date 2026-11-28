import { themeArtUrl, type NightTheme } from '../lib/themes';

/**
 * A theme's wide picture for satori (link preview, recap), as a data URL.
 *
 * The picture is a static file of the web export (public/themes/...), so it
 * is fetched from the same origin the request came in on. Fetched here
 * rather than handed to satori as a URL so that a failure -- a preview
 * deployment behind Vercel's login, a timeout, a missing file -- falls back
 * to the theme's tile art instead of failing the whole image.
 * Underscore-prefixed, so Vercel bundles it but never serves it.
 */
export async function loadWideArt(theme: NightTheme, origin: string): Promise<string | null> {
  if (!theme.art) return null;
  try {
    const res = await fetch(themeArtUrl(origin, theme.art.wide.path), {
      signal: AbortSignal.timeout(4000),
    });
    const contentType = res.headers.get('content-type') ?? '';
    if (!res.ok || !/^image\/(jpeg|png)/.test(contentType)) return null;
    return `data:${contentType.split(';')[0]};base64,${toBase64(await res.arrayBuffer())}`;
  } catch {
    return null;
  }
}

function toBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(binary);
}
