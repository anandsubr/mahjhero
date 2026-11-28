// @vitest-environment node
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The design-drift guard (docs/design/RULES.md). Scans app/ and components/
 * for the four kinds of drift the Linen & Jade cleanup removed:
 *
 *   colour     a hard-coded #hex / rgb() / rgba() -- use lib/theme.ts
 *   heading    DM Serif Display (type.heading) with a fontWeight -- it has
 *              one weight and is never bolded
 *   small      a fontSize under 16 -- nothing under 16px
 *   accentFill backgroundColor: colors.accent[700|800] -- the old filled
 *              "rust" selection pill / primary; use colors.primary or
 *              colors.selectedFill
 *
 * Existing exceptions live in lib/design-drift-baseline.json as counts per
 * file. The test fails when any count goes UP or a new file appears, so
 * new code can't add drift. Counts going down is the point: when you clean
 * a file, lower its number (run with UPDATE_DRIFT_BASELINE=1 to rewrite the
 * file), and the baseline shrinks toward zero batch by batch.
 */

type Kind = 'colour' | 'heading' | 'small' | 'accentFill';
type Counts = Record<string, Partial<Record<Kind, number>>>;

const ROOT = join(__dirname, '..');
const DIRS = ['app', 'components'];
const BASELINE = join(__dirname, 'design-drift-baseline.json');

function files(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === '__tests__') continue;
      out.push(...files(p));
    } else if (/\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) {
      out.push(p);
    }
  }
  return out;
}

function isComment(line: string): boolean {
  const t = line.trim();
  return t.startsWith('//') || t.startsWith('*') || t.startsWith('/*');
}

export function scan(source: string): Partial<Record<Kind, number>> {
  const counts: Partial<Record<Kind, number>> = {};
  const add = (k: Kind, n = 1) => {
    if (n > 0) counts[k] = (counts[k] ?? 0) + n;
  };
  for (const line of source.split('\n')) {
    if (isComment(line)) continue;
    const code = line.replace(/\/\/.*$/, '');
    add('colour', (code.match(/['"`]#[0-9a-fA-F]{3,8}['"`]|rgba?\(/g) ?? []).length);
    if (/type\.heading/.test(code) && /fontWeight/.test(code)) add('heading');
    for (const m of code.matchAll(/fontSize:\s*(\d+(?:\.\d+)?)/g)) {
      if (Number(m[1]) < 16) add('small');
    }
    add('accentFill', (code.match(/backgroundColor:\s*colors\.accent\[(700|800)\]/g) ?? []).length);
  }
  return counts;
}

function current(): Counts {
  const all: Counts = {};
  for (const dir of DIRS) {
    for (const f of files(join(ROOT, dir))) {
      const c = scan(readFileSync(f, 'utf8'));
      if (Object.keys(c).length > 0) all[relative(ROOT, f)] = c;
    }
  }
  return all;
}

describe('scan', () => {
  it('finds each kind of drift and skips comments', () => {
    const src = [
      "  a: { color: '#fff', backgroundColor: 'rgba(0,0,0,0.5)' },",
      "  b: { fontFamily: type.heading, fontWeight: '700' },",
      '  c: { fontSize: 13 }, d: { fontSize: 16 },',
      '  e: { backgroundColor: colors.accent[700] },',
      "  // f: { color: '#000', fontSize: 10 }",
    ].join('\n');
    expect(scan(src)).toEqual({ colour: 2, heading: 1, small: 1, accentFill: 1 });
  });
});

describe('design drift (docs/design/RULES.md)', () => {
  it('adds no new drift beyond lib/design-drift-baseline.json', () => {
    const now = current();
    if (process.env.UPDATE_DRIFT_BASELINE) {
      writeFileSync(BASELINE, `${JSON.stringify(now, null, 2)}\n`);
    }
    const baseline = JSON.parse(readFileSync(BASELINE, 'utf8')) as Counts;
    const grew: string[] = [];
    for (const [file, counts] of Object.entries(now)) {
      for (const [kind, n] of Object.entries(counts) as [Kind, number][]) {
        const allowed = baseline[file]?.[kind] ?? 0;
        if (n > allowed) grew.push(`${file}: ${kind} ${allowed} -> ${n}`);
      }
    }
    expect(grew, 'New design drift. See docs/design/RULES.md; use lib/theme.ts tokens.').toEqual([]);
  });
});
