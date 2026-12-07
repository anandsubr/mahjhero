import type { SkillLevel } from './profile';

export type ReseatTable = { id: string; label: string; capacity: number; held: number }; // held = held-invite seats at this table
export type ReseatPlayer = {
  bookingId: string;
  groupId: string;
  name: string;
  skill: SkillLevel | null;
  tableId: string;
};
export type ReseatPlan = {
  tables: { tableId: string; bookingIds: string[] }[]; // same order as input tables
  moved: string[]; // bookingIds whose table changed
  enoughExperienced: boolean; // false when experienced units < tables
};

type Unit = { players: ReseatPlayer[]; size: number; experienced: boolean; home: string };

const NODE_CAP = 200_000;

const isExperienced = (p: ReseatPlayer) => p.skill === 'intermediate' || p.skill === 'advanced';

/** Players sharing a groupId. A unit's home is its first member's table. */
function buildUnits(players: ReseatPlayer[]): Unit[] {
  const byGroup = new Map<string, ReseatPlayer[]>();
  for (const p of players) byGroup.set(p.groupId, [...(byGroup.get(p.groupId) ?? []), p]);
  return [...byGroup.values()].map((members) => ({
    players: members,
    size: members.length,
    experienced: members.some(isExperienced),
    home: members[0].tableId,
  }));
}

function shuffled<T>(items: T[], random: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** The current seating, unchanged (only when no valid assignment exists). Seated players only. */
function currentPlan(tables: ReseatTable[], players: ReseatPlayer[], enough: boolean): ReseatPlan {
  return {
    tables: tables.map((t) => ({
      tableId: t.id,
      bookingIds: players.filter((p) => p.tableId === t.id).map((p) => p.bookingId),
    })),
    moved: [],
    enoughExperienced: enough,
  };
}

type Score = { covered: number; spread: number; moved: number };

/** True when `a` ranks strictly better than `b`: more covered, then smaller spread, then fewer moved. */
function better(a: Score, b: Score, useMoved: boolean): boolean {
  if (a.covered !== b.covered) return a.covered > b.covered;
  if (a.spread !== b.spread) return a.spread < b.spread;
  return useMoved && a.moved < b.moved;
}

/**
 * Suggest a new seating. A unit is everyone sharing a `groupId` (booked
 * together); units are never split and a table never gets more than its room
 * (`capacity - held`). Callers pass only seated players, whose `tableId` is
 * one of `tables`. Among all valid assignments the search picks, in order:
 *  1. the most tables holding an experienced unit (intermediate or advanced);
 *  2. the smallest difference between the fullest and emptiest table (tables
 *     with no room left are ignored for this);
 *  3. with `keepPlaces` (default), the fewest players moved.
 * Remaining ties are broken with `random`, so `keepPlaces: false` ("Shuffle
 * again") varies. The search is capped (about 200k nodes) and returns the best
 * found. A valid current seating seeds the search, so a capped search never
 * returns anything worse than it. If no valid assignment exists, the current seating comes back with
 * `moved: []`.
 */
export function suggestReseat(
  tables: ReseatTable[],
  players: ReseatPlayer[],
  opts: { keepPlaces?: boolean; random?: () => number } = {},
): ReseatPlan {
  const keepPlaces = opts.keepPlaces ?? true;
  const random = opts.random ?? Math.random;
  const units = shuffled(buildUnits(players), random).sort((a, b) => b.size - a.size);
  const expUnits = units.filter((u) => u.experienced).length;
  const enough = expUnits >= tables.length;

  const rooms = tables.map((t) => Math.max(0, t.capacity - t.held));
  const homeIdx = units.map((u) => tables.findIndex((t) => t.id === u.home));
  const used = tables.map(() => 0);
  const expAt = tables.map(() => 0);
  const choice: number[] = [];
  const active = rooms.map((r, i) => i).filter((i) => rooms[i] > 0);
  const perfectSpread = active.length === 0 || players.length % active.length === 0 ? 0 : 1;
  const perfectCovered = Math.min(active.length, expUnits);

  let best: { score: Score; choice: number[] } | null = null;
  let ties = 0;
  let nodes = 0;
  let movedSoFar = 0;
  let done = false;

  // Experienced units still to place after index k, for the coverage bound.
  const expLeft = units.map((_, k) => units.slice(k).filter((u) => u.experienced).length);

  const leaf = () => {
    const covered = expAt.filter((n) => n > 0).length;
    const spread = active.length === 0 ? 0 : Math.max(...active.map((i) => used[i])) - Math.min(...active.map((i) => used[i]));
    const score = { covered, spread, moved: movedSoFar };
    let accepted = false;
    if (!best || better(score, best.score, keepPlaces)) {
      best = { score, choice: [...choice] };
      ties = 1;
      accepted = true;
    } else if (!better(best.score, score, keepPlaces)) {
      ties++; // equal rank: keep each tied optimum with equal probability
      if (random() * ties < 1) {
        best = { score, choice: [...choice] };
        accepted = true;
      }
    }
    if (!accepted) return; // a rejected leaf never ends the search
    const top = best.score;
    if (top.covered === perfectCovered && top.spread <= perfectSpread && (!keepPlaces || top.moved === 0)) {
      done = true;
    }
  };

  const search = (k: number) => {
    if (done || nodes++ > NODE_CAP) return;
    if (k === units.length) return leaf();
    const covered = expAt.filter((n) => n > 0).length;
    if (best && covered + Math.min(expLeft[k], tables.length) < best.score.covered) return;
    const unit = units[k];
    const order = shuffled(tables.map((_, i) => i), random).sort((a, b) => used[a] - used[b]);
    if (keepPlaces && homeIdx[k] >= 0) order.unshift(...order.splice(order.indexOf(homeIdx[k]), 1));
    for (const i of order) {
      if (used[i] + unit.size > rooms[i]) continue;
      const moves = keepPlaces && homeIdx[k] !== i ? unit.size : 0;
      if (best && keepPlaces && best.score.covered === perfectCovered && best.score.spread <= perfectSpread && movedSoFar + moves > best.score.moved) continue;
      used[i] += unit.size;
      if (unit.experienced) expAt[i]++;
      movedSoFar += moves;
      choice.push(i);
      search(k + 1);
      choice.pop();
      movedSoFar -= moves;
      if (unit.experienced) expAt[i]--;
      used[i] -= unit.size;
    }
  };

  // Seed with the current seating when it is valid (units whole, within room).
  const currentValid =
    units.every((u, k) => homeIdx[k] >= 0 && u.players.every((p) => p.tableId === u.home)) &&
    units.reduce((acc, u, k) => ((acc[homeIdx[k]] += u.size), acc), tables.map(() => 0)).every((n, i) => n <= rooms[i]);
  if (currentValid) {
    units.forEach((u, k) => {
      used[homeIdx[k]] += u.size;
      if (u.experienced) expAt[homeIdx[k]]++;
      choice.push(homeIdx[k]);
    });
    leaf();
    // A shuffle should move people: any equally good found leaf replaces the seed.
    if (!keepPlaces) {
      done = false;
      ties = 0;
    }
    units.forEach((u, k) => {
      used[homeIdx[k]] -= u.size;
      if (u.experienced) expAt[homeIdx[k]]--;
    });
    choice.length = 0;
  }
  search(0);

  if (!best) return currentPlan(tables, players, enough);
  const picked: number[] = (best as { choice: number[] }).choice;
  const seated: string[][] = tables.map(() => []);
  const resultTable = new Map<string, string>();
  units.forEach((u, k) =>
    u.players.forEach((p) => {
      seated[picked[k]].push(p.bookingId);
      resultTable.set(p.bookingId, tables[picked[k]].id);
    }),
  );
  return {
    tables: tables.map((t, i) => ({ tableId: t.id, bookingIds: seated[i] })),
    moved: players.filter((p) => resultTable.get(p.bookingId) !== p.tableId).map((p) => p.bookingId),
    enoughExperienced: enough,
  };
}
