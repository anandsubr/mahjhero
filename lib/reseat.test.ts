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

  const covered = (plan: ReturnType<typeof suggestReseat>, players: ReseatPlayer[]) =>
    plan.tables.filter((t) =>
      t.bookingIds.some((id) => {
        const s = players.find((p) => p.bookingId === id)!.skill;
        return s === 'intermediate' || s === 'advanced';
      }),
    ).length;

  it('counterexample_b_is_balanced_with_one_move', () => {
    const tables = [table('A'), table('B'), table('C')];
    const players = [
      player('z1', 'A', 'beginner', 'Z'),
      player('z2', 'A', 'beginner', 'Z'),
      player('z3', 'A', 'beginner', 'Z'),
      player('e', 'B', 'advanced', 'e'),
      player('e1', 'C', 'advanced', 'E'),
      player('e2', 'C', 'intermediate', 'E'),
      player('b', 'C', 'beginner', 'b'),
    ];
    for (let seed = 1; seed <= 200; seed++) {
      const plan = suggestReseat(tables, players, { random: mulberry32(seed) });
      expect(sizes(plan).sort()).toEqual([2, 2, 3]);
      expect(covered(plan, players)).toBe(2);
      expect(plan.moved).toEqual(['b']);
    }
  });

  it('covers_three_tables_when_possible_with_uneven_rooms', () => {
    const tables = [table('T0', 3), table('T1', 3), table('T2', 4), table('T3', 4)];
    const players = [
      player('a1', 'T0', 'beginner', 'a'),
      player('a2', 'T0', 'beginner', 'a'),
      player('a3', 'T0', 'beginner', 'a'),
      player('p1', 'T3', 'advanced', 'p'),
      player('p2', 'T3', 'beginner', 'p'),
      player('s', 'T1', 'advanced', 's'),
      player('c1', 'T2', 'beginner', 'c'),
      player('c2', 'T2', 'beginner', 'c'),
      player('c3', 'T2', 'beginner', 'c'),
      player('q1', 'T3', 'intermediate', 'q'),
      player('q2', 'T3', 'beginner', 'q'),
    ];
    for (let seed = 1; seed <= 100; seed++) {
      for (const keepPlaces of [true, false]) {
        const plan = suggestReseat(tables, players, { keepPlaces, random: mulberry32(seed) });
        expect(covered(plan, players)).toBe(3);
      }
    }
  });

  it('matches_brute_force_optimum_on_valid_current_seatings', () => {
    for (let seed = 1; seed <= 150; seed++) {
      const rnd = mulberry32(seed + 1000);
      const nTables = 2 + Math.floor(rnd() * 3);
      const tables = Array.from({ length: nTables }, (_, i) => table(`T${i}`, 4, Math.floor(rnd() * 2)));
      const rooms = tables.map((t) => t.capacity - t.held);
      const skills: (SkillLevel | null)[] = ['beginner', 'intermediate', 'advanced', null];
      const players: ReseatPlayer[] = [];
      let g = 0;
      tables.forEach((t, ti) => {
        let left = rooms[ti];
        while (left > 0 && players.length < 14 && rnd() < 0.8) {
          const size = Math.min(left, 1 + Math.floor(rnd() * 3));
          g++;
          for (let k = 0; k < size; k++) {
            players.push(player(`p${players.length}`, t.id, skills[Math.floor(rnd() * 4)], `g${g}`));
          }
          left -= size;
        }
      });
      if (players.length === 0) continue;
      const groups = [...new Set(players.map((p) => p.groupId))].map((id) => players.filter((p) => p.groupId === id));
      if (groups.length > 8) continue;
      const score = (assign: number[]) => {
        const used = tables.map(() => 0);
        const exp = tables.map(() => false);
        groups.forEach((m, k) => {
          used[assign[k]] += m.length;
          if (m.some((p) => p.skill === 'intermediate' || p.skill === 'advanced')) exp[assign[k]] = true;
        });
        if (used.some((u, i) => u > rooms[i])) return null;
        const live = used.filter((_, i) => rooms[i] > 0);
        return { cov: exp.filter(Boolean).length, spread: Math.max(...live) - Math.min(...live) };
      };
      let opt = { cov: -1, spread: 99 };
      const walk = (k: number, assign: number[]) => {
        if (k === groups.length) {
          const s = score(assign);
          if (s && (s.cov > opt.cov || (s.cov === opt.cov && s.spread < opt.spread))) opt = s;
          return;
        }
        for (let i = 0; i < nTables; i++) walk(k + 1, [...assign, i]);
      };
      walk(0, []);
      const current = score(groups.map((m) => tables.findIndex((t) => t.id === m[0].tableId)))!;
      for (const keepPlaces of [true, false]) {
        const plan = suggestReseat(tables, players, { keepPlaces, random: mulberry32(seed) });
        const placed = plan.tables.flatMap((t) => t.bookingIds).sort();
        expect(placed).toEqual(players.map((p) => p.bookingId).sort());
        plan.tables.forEach((t, i) => expect(t.bookingIds.length).toBeLessThanOrEqual(rooms[i]));
        for (const m of groups) expect(new Set(m.map((p) => tableOf(plan, p.bookingId))).size).toBe(1);
        expect(covered(plan, players)).toBe(opt.cov);
        const counts = sizes(plan);
        const live = counts.filter((_, i) => rooms[i] > 0);
        expect(Math.max(...live) - Math.min(...live)).toBe(opt.spread);
        if (keepPlaces && current.cov === opt.cov && current.spread === opt.spread) {
          expect(plan.moved).toEqual([]);
        }
      }
    }
  });

  // Full 4-seat tables, singles and pairs alternating, every fifth player advanced.
  const bigSeating = (nTables: number, heldFirst = false) => {
    const tables = Array.from({ length: nTables }, (_, i) => table(`T${i}`, 4, heldFirst && i === 0 ? 4 : 0));
    const players: ReseatPlayer[] = [];
    let n = 0;
    let g = 0;
    tables.forEach((t, ti) => {
      if (heldFirst && ti === 0) return;
      let left = 4;
      let pair = ti % 2 === 0;
      while (left > 0) {
        const size = Math.min(left, pair ? 2 : 1);
        g++;
        for (let k = 0; k < size; k++, n++) {
          players.push(player(`p${n}`, t.id, n % 5 === 0 ? 'advanced' : 'beginner', `g${g}`));
        }
        left -= size;
        pair = !pair;
      }
    });
    return { tables, players };
  };

  it.each([
    [6, false],
    [8, false],
    [10, false],
    [8, true],
    [10, true],
  ])('big_tables_%i_held_first_%s_never_worse_than_current', (nTables, heldFirst) => {
    const { tables, players } = bigSeating(nTables, heldFirst);
    const current = {
      tables: tables.map((t) => ({ tableId: t.id, bookingIds: players.filter((p) => p.tableId === t.id).map((p) => p.bookingId) })),
    } as ReturnType<typeof suggestReseat>;
    const currentCovered = covered(current, players);
    for (let seed = 1; seed <= 5; seed++) {
      const t0 = Date.now();
      const kept = suggestReseat(tables, players, { random: mulberry32(seed) });
      expect(Date.now() - t0).toBeLessThan(1000);
      expect(kept.moved).toEqual([]);
      expect(covered(kept, players)).toBe(currentCovered);
      const t1 = Date.now();
      const fresh = suggestReseat(tables, players, { keepPlaces: false, random: mulberry32(seed) });
      expect(Date.now() - t1).toBeLessThan(1000);
      expect(covered(fresh, players)).toBeGreaterThanOrEqual(currentCovered);
    }
  });

  it.each([
    [4, false],
    [6, false],
    [8, false],
    [8, true],
  ])('shuffle_always_moves_someone_%i_held_first_%s', (nTables, heldFirst) => {
    const { tables, players } = bigSeating(nTables, heldFirst);
    for (let seed = 1; seed <= 40; seed++) {
      const plan = suggestReseat(tables, players, { keepPlaces: false, random: mulberry32(seed) });
      expect(plan.moved.length).toBeGreaterThan(0);
    }
  });
});
