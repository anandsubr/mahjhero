import { describe, expect, it } from 'vitest';
import { parseToken, shapePreview } from '../logic';

const TOKEN = 'abcdefghijklmnopqrstuvwxyz_-0123';

describe('parseToken', () => {
  it('accepts a link token and trims it', () => {
    expect(parseToken(TOKEN)).toBe(TOKEN);
    expect(parseToken(` ${TOKEN} `)).toBe(TOKEN);
  });

  it('refuses a missing, short, long or odd-looking token', () => {
    expect(parseToken(null)).toBeNull();
    expect(parseToken('short')).toBeNull();
    expect(parseToken('x'.repeat(101))).toBeNull();
    expect(parseToken(`${TOKEN}/../x`)).toBeNull();
    expect(parseToken(`${TOKEN}%20`)).toBeNull();
  });
});

describe('shapePreview', () => {
  it('passes the preview fields through', () => {
    expect(
      shapePreview({
        name: 'Tuesday Tiles', host_first_name: 'Priya', rhythm: 'Tuesdays', area: 'Suwanee',
        member_count: 7, requires_approval: true,
      }),
    ).toEqual({
      name: 'Tuesday Tiles', host_first_name: 'Priya', rhythm: 'Tuesdays', area: 'Suwanee',
      member_count: 7, requires_approval: true,
    });
  });

  it('drops anything else and fills gaps', () => {
    const shaped = shapePreview({ name: 'G', member_count: '3', secret: 'x', requires_approval: 'yes' });
    expect(shaped).toEqual({
      name: 'G', host_first_name: '', rhythm: '', area: '', member_count: 3, requires_approval: false,
    });
    expect('secret' in shaped).toBe(false);
    expect(shapePreview({ member_count: null }).member_count).toBe(0);
  });
});
