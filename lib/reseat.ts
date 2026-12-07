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

type Unit = { players: ReseatPlayer[]; size: number; experienced: boolean; homeTableId: string };

const isExperienced = (p: ReseatPlayer) => p.skill === 'intermediate' || p.skill === 'advanced';

function buildUnits(players: ReseatPlayer[]): Unit[] {
  const byGroup = new Map<string, ReseatPlayer[]>();
  for (const p of players) byGroup.set(p.groupId, [...(byGroup.get(p.groupId) ?? []), p]);
  return [...byGroup.values()].map((members) => ({
    players: members,
    size: members.length,
    experienced: members.some(isExperienced),
    homeTableId: members[0].tableId,
  }));
}

/** Spread `total` over the tables as evenly as room allows: fill the smallest first, never above room. */
function targetSizes(total: number, rooms: number[]): number[] {
  const targets = rooms.map(() => 0);
  for (let left = total; left > 0; left--) {
    let best = -1;
    rooms.forEach((room, i) => {
      if (targets[i] < room && (best < 0 || targets[i] < targets[best])) best = i;
    });
    if (best < 0) break;
    targets[best]++;
  }
  return targets;
}

function shuffled<T>(items: T[], random: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** The current seating, unchanged (used when no valid arrangement exists). */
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

/**
 * Suggest a new seating. A unit is everyone sharing a `groupId` (booked
 * together); units are never split. Rules:
 * - one experienced unit (intermediate or advanced member) per table when
 *   there are enough of them, otherwise `enoughExperienced` is false;
 * - table sizes as even as room (`capacity - held`) and unit sizes allow;
 * - with `keepPlaces` (default) people stay put where that doesn't break the
 *   rules above; with `keepPlaces: false` it is a fresh shuffle.
 * If no arrangement fits, the current seating is returned with `moved: []`.
 */
export function suggestReseat(
  tables: ReseatTable[],
  players: ReseatPlayer[],
  opts: { keepPlaces?: boolean; random?: () => number } = {},
): ReseatPlan {
  const keepPlaces = opts.keepPlaces ?? true;
  const random = opts.random ?? Math.random;
  const units = buildUnits(players);
  const enough = units.filter((u) => u.experienced).length >= tables.length;

  const rooms = tables.map((t) => Math.max(0, t.capacity - t.held));
  const targets = targetSizes(players.length, rooms);
  const used = tables.map(() => 0);
  const seated: Unit[][] = tables.map(() => []);
  const unplaced = new Set(units);

  const place = (unit: Unit, i: number) => {
    seated[i].push(unit);
    used[i] += unit.size;
    unplaced.delete(unit);
  };
  const pick = <T>(items: T[]): T => items[Math.floor(random() * items.length)];

  // Pass 1: an experienced unit for each table.
  tables.forEach((t, i) => {
    if (seated[i].some((u) => u.experienced)) return;
    const candidates = [...unplaced].filter((u) => u.experienced);
    const fitsTarget = candidates.filter((u) => used[i] + u.size <= targets[i]);
    const fitsRoom = candidates.filter((u) => used[i] + u.size <= rooms[i]);
    const pool = fitsTarget.length > 0 ? fitsTarget : fitsRoom;
    if (pool.length === 0) return;
    const here = keepPlaces ? pool.filter((u) => u.homeTableId === t.id) : [];
    place(here.length > 0 ? here[0] : pick(pool), i);
  });

  // Pass 2: the rest, largest first.
  const rest = shuffled([...unplaced], random).sort((a, b) => b.size - a.size);
  for (const unit of rest) {
    const home = tables.findIndex((t) => t.id === unit.homeTableId);
    let chosen = -1;
    if (keepPlaces && home >= 0 && used[home] + unit.size <= targets[home]) chosen = home;
    if (chosen < 0) {
      const slack = (i: number) => targets[i] - used[i];
      const under = tables.map((_, i) => i).filter((i) => used[i] + unit.size <= targets[i]);
      const byRoom = tables.map((_, i) => i).filter((i) => used[i] + unit.size <= rooms[i]);
      const pool = under.length > 0 ? under : byRoom;
      if (pool.length === 0) return currentPlan(tables, players, enough);
      // Furthest under target (for the by-room fallback: the emptiest relative to target).
      const best = Math.max(...pool.map(slack));
      chosen = pick(pool.filter((i) => slack(i) === best));
    }
    place(unit, chosen);
  }

  const resultTable = new Map<string, string>();
  seated.forEach((list, i) => list.forEach((u) => u.players.forEach((p) => resultTable.set(p.bookingId, tables[i].id))));
  return {
    tables: tables.map((t, i) => ({
      tableId: t.id,
      bookingIds: seated[i].flatMap((u) => u.players.map((p) => p.bookingId)),
    })),
    moved: players.filter((p) => resultTable.get(p.bookingId) !== p.tableId).map((p) => p.bookingId),
    enoughExperienced: enough,
  };
}
