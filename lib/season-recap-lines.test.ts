import { describe, expect, it } from 'vitest';
import { seasonHeading, seasonStatLines } from './season-recap-lines';

const none = { games: 0, winners: 0, newMembers: 0, mostHosted: null };

describe('seasonStatLines', () => {
  it('uses plurals', () => {
    expect(
      seasonStatLines({ games: 12, winners: 4, newMembers: 3, mostHosted: { names: ['Ana'], count: 5 } }),
    ).toEqual(['12 games played', '4 different winners', '3 new members', 'Most hosted: Ana (5)']);
  });

  it('uses singulars', () => {
    expect(
      seasonStatLines({ games: 1, winners: 1, newMembers: 1, mostHosted: { names: ['Ana', 'Bea'], count: 1 } }),
    ).toEqual(['1 game played', '1 winner', '1 new member', 'Most hosted: Ana and Bea (1 each)']);
  });

  it('omits empty lines but always counts games', () => {
    expect(seasonStatLines(none)).toEqual(['0 games played']);
    expect(seasonStatLines({ ...none, games: 2, mostHosted: { names: [], count: 2 } })).toEqual(['2 games played']);
    expect(seasonStatLines({ ...none, games: 2, mostHosted: { names: ['Ana'], count: 0 } })).toEqual([
      '2 games played',
    ]);
  });

  it('names at most two hosts', () => {
    expect(seasonStatLines({ ...none, games: 6, mostHosted: { names: ['Ana', 'Bea', 'Cy'], count: 2 } })).toEqual([
      '6 games played',
      'Most hosted: Ana and Bea (2 each)',
    ]);
  });
});

describe('seasonHeading', () => {
  it('titles a season "<Label> recap"', () => {
    expect(seasonHeading('season', 'Fall 2026')).toEqual({ title: 'Fall 2026 recap', subline: null });
  });

  it('titles the year with its subline', () => {
    expect(seasonHeading('year', 'Your year of mahj')).toEqual({
      title: 'Your year of mahj',
      subline: 'Before the new card comes out',
    });
  });
});
