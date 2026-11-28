/**
 * The pure half of the group-link function: reading the token off the
 * request and shaping what group_link_preview returns. index.ts does the I/O.
 */

/** A token worth asking the database about (link tokens are 32 characters). */
export function parseToken(raw: string | null): string | null {
  if (typeof raw !== 'string') return null;
  const token = raw.trim();
  if (token.length < 20 || token.length > 100) return null;
  if (!/^[A-Za-z0-9_-]+$/.test(token)) return null;
  return token;
}

export type GroupPreview = {
  name: string;
  host_first_name: string;
  rhythm: string;
  area: string;
  member_count: number;
  requires_approval: boolean;
};

/** Only the fields the join page shows, with safe defaults. */
export function shapePreview(raw: Record<string, unknown>): GroupPreview {
  const text = (v: unknown) => (typeof v === 'string' ? v : '');
  const count = Number(raw.member_count);
  return {
    name: text(raw.name),
    host_first_name: text(raw.host_first_name),
    rhythm: text(raw.rhythm),
    area: text(raw.area),
    member_count: Number.isFinite(count) && count > 0 ? Math.floor(count) : 0,
    requires_approval: raw.requires_approval === true,
  };
}
