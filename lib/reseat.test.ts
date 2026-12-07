import { describe, expect, it } from 'vitest';
import { suggestReseat, type ReseatPlayer, type ReseatTable } from './reseat';
import type { SkillLevel } from './profile';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const table = (id: string, capacity = 4, held = 0): ReseatTable => ({ id, label: id, capacity, held });
const player = (
  id: string,
  tableId: string,
  skill: SkillLevel | null,
  groupId = id,
): ReseatPlayer => ({ bookingId: id, groupId, name: id, skill, tableId });

const sizes = (plan: ReturnType<typeof suggestReseat>) => plan.tables.map((t) => t.bookingIds.length);
const tableOf = (plan: ReturnType<typeof suggestReseat>, id: string) =>
  plan.tables.find((t) => t.bookingIds.includes(id))!.tableId;

describe('suggestReseat', () => {
  it('one_experienced_per_table_when_possible', () => {
    // Both experienced players start at table A.
    const tables = [table('A'), table('B')];
    const players = [
      player('p1', 'A', 'advanced'),
      player('p2', 'A', 'intermediate'),
      player('p3', 'A', 'beginner'),
      player('p4', 'A', 'beginner'),
      player('p5', 'B', 'beginner'),
      player('p6', 'B', 'beginner'),
    ];
    for (const seed of [1, 2, 3]) {
      const plan = suggestReseat(tables, players, { random: mulberry32(seed) });
      expect(tableOf(plan, 'p1')).not.toBe(tableOf(plan, 'p2'));
      expect(plan.enoughExperienced).toBe(true);
    }
  });

  it('booked_together_stay_together', () => {
    const tables = [table('A'), table('B')];
    const players = [
      player('p1', 'A', 'advanced'),
      player('p2', 'A', 'beginner', 'duo'),
      player('p3', 'B', 'beginner', 'duo'),
      player('p4', 'B', 'intermediate'),
      player('p5', 'B', 'beginner'),
      player('p6', 'A', 'beginner'),
    ];
    const plan = suggestReseat(tables, players, { keepPlaces: false, random: mulberry32(7) });
    expect(tableOf(plan, 'p2')).toBe(tableOf(plan, 'p3'));
  });

  it('balances_sizes', () => {
    const tables = [table('A'), table('B')];
    const players = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((id, i) =>
      player(id, i < 4 ? 'A' : 'B', i < 2 ? 'advanced' : 'beginner'),
    );
    const plan = suggestReseat(tables, players, { random: mulberry32(4) });
    expect(sizes(plan).sort()).toEqual([3, 4]);
  });

  it('keeps_places_when_already_good', () => {
    const tables = [table('A'), table('B')];
    const players = [
      player('p1', 'A', 'advanced'),
      player('p2', 'A', 'beginner'),
      player('p3', 'A', 'beginner'),
      player('p4', 'B', 'intermediate'),
      player('p5', 'B', 'beginner'),
      player('p6', 'B', 'beginner'),
    ];
    for (const seed of [1, 2, 3, 4, 5]) {
      const plan = suggestReseat(tables, players, { random: mulberry32(seed) });
      expect(plan.moved).toEqual([]);
    }
  });

  it('not_enough_experienced_flagged_and_still_balanced', () => {
    const tables = [table('A'), table('B'), table('C')];
    const players = Array.from({ length: 9 }, (_, i) =>
      player(`p${i}`, 'A', i === 0 ? 'advanced' : 'beginner'),
    );
    const plan = suggestReseat(tables, players, { random: mulberry32(9) });
    expect(plan.enoughExperienced).toBe(false);
    expect(sizes(plan)).toEqual([3, 3, 3]);
  });

  it('respects_held_seats', () => {
    const tables = [table('A', 4, 2), table('B', 4, 0)];
    const players = ['a', 'b', 'c', 'd', 'e'].map((id, i) =>
      player(id, i < 2 ? 'A' : 'B', i % 2 === 0 ? 'advanced' : 'beginner'),
    );
    const plan = suggestReseat(tables, players, { random: mulberry32(3) });
    expect(plan.tables[0].bookingIds.length).toBeLessThanOrEqual(2);
    expect(plan.tables[1].bookingIds.length).toBeLessThanOrEqual(4);
    expect(sizes(plan).reduce((a, b) => a + b, 0)).toBe(5);
  });

  it('shuffle_differs_from_current', () => {
    const tables = [table('A'), table('B')];
    const players = [
      player('p1', 'A', 'advanced'),
      player('p2', 'A', 'beginner'),
      player('p3', 'A', 'beginner'),
      player('p4', 'A', 'beginner'),
      player('p5', 'B', 'intermediate'),
      player('p6', 'B', 'beginner'),
      player('p7', 'B', 'beginner'),
      player('p8', 'B', 'beginner'),
    ];
    const differs = [11, 12].map((seed) => {
      const plan = suggestReseat(tables, players, { keepPlaces: false, random: mulberry32(seed) });
      return plan.moved.length > 0;
    });
    expect(differs.some(Boolean)).toBe(true);
  });

  it('never_exceeds_room', () => {
    for (let seed = 1; seed <= 50; seed++) {
      const rnd = mulberry32(seed);
      const nTables = 1 + Math.floor(rnd() * 4);
      const tables = Array.from({ length: nTables }, (_, i) =>
        table(`T${i}`, 4, Math.floor(rnd() * 2)),
      );
      const room = tables.map((t) => t.capacity - t.held);
      const budget = room.reduce((a, b) => a + b, 0);
      const skills: (SkillLevel | null)[] = ['beginner', 'intermediate', 'advanced', null];
      const players: ReseatPlayer[] = [];
      const n = Math.min(budget, Math.floor(rnd() * 14));
      for (let i = 0; i < n; i++) {
        players.push(
          player(
            `p${i}`,
            tables[Math.floor(rnd() * nTables)].id,
            skills[Math.floor(rnd() * 4)],
            `g${Math.floor(rnd() * Math.max(1, n - 2))}`,
          ),
        );
      }
      const plan = suggestReseat(tables, players, {
        keepPlaces: rnd() < 0.5,
        random: mulberry32(seed * 31),
      });
      expect(plan.tables.map((t) => t.tableId)).toEqual(tables.map((t) => t.id));
      plan.tables.forEach((t, i) => expect(t.bookingIds.length).toBeLessThanOrEqual(room[i]));
      const placed = plan.tables.flatMap((t) => t.bookingIds).sort();
      expect(placed).toEqual(players.map((p) => p.bookingId).sort());
      const byGroup = new Map<string, Set<string>>();
      for (const p of players) {
        const set = byGroup.get(p.groupId) ?? new Set<string>();
        set.add(tableOf(plan, p.bookingId));
        byGroup.set(p.groupId, set);
      }
      // Groups intact unless the fallback (current arrangement) was returned.
      if (plan.moved.length > 0) for (const set of byGroup.values()) expect(set.size).toBe(1);
    }
  });
});
