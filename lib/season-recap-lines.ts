/**
 * The season recap's copy (batch 4c-2), shared by the share image
 * (api/recap/season/[id].ts) and the in-app card so the two never drift.
 * Pure: no React Native, no Supabase, so the Vercel route can import it.
 *
 * Every line but the games count is left out when it would be empty: no
 * "0 winners", no "Most hosted" without a host. No ranks, points or streaks.
 */

export type SeasonLineStats = {
  games: number;
  winners: number;
  newMembers: number;
  mostHosted: { names: string[]; count: number } | null;
};

/**
 * "<N> games played" (always), "<M> different winners", "<K> new members",
 * "Most hosted: <A> (<n>)" or "Most hosted: <A> and <B> (<n> each)".
 */
export function seasonStatLines(stats: SeasonLineStats): string[] {
  const lines = [stats.games === 1 ? '1 game played' : `${stats.games} games played`];
  if (stats.winners > 0) {
    lines.push(stats.winners === 1 ? '1 winner' : `${stats.winners} different winners`);
  }
  if (stats.newMembers > 0) {
    lines.push(stats.newMembers === 1 ? '1 new member' : `${stats.newMembers} new members`);
  }
  const names = (stats.mostHosted?.names ?? []).filter((n) => n.length > 0).slice(0, 2);
  const count = stats.mostHosted?.count ?? 0;
  if (names.length === 1 && count > 0) lines.push(`Most hosted: ${names[0]} (${count})`);
  if (names.length === 2 && count > 0) lines.push(`Most hosted: ${names[0]} and ${names[1]} (${count} each)`);
  return lines;
}

/** "<Label> recap" for a season; the year has its own title and a subline. */
export function seasonHeading(kind: 'season' | 'year', label: string): { title: string; subline: string | null } {
  if (kind === 'year') return { title: 'Your year of mahj', subline: 'Before the new card comes out' };
  return { title: `${label} recap`, subline: null };
}
