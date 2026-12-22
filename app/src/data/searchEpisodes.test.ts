/** Tests for the home page's search and its grouping by year. */
import { describe, expect, it } from 'vitest';
import { groupByYear, searchEpisodes, type Searchable } from './searchEpisodes.ts';

/** An episode with only what these functions read: its title and date. */
function made(title: string, publishedAt: string): Searchable {
  return { episode: { title, publishedAt } };
}

const lake = made('The Lake House', '2021-03-09');
const cafe = made('Café on the Keeper’s Road', '2020-07-20');
const pills = made('Pills by the Lake', '2020-01-06');
const all = [lake, cafe, pills];

describe('searchEpisodes', () => {
  it('returns everything for a blank search', () => {
    expect(searchEpisodes(all, '')).toEqual(all);
    expect(searchEpisodes(all, '   ')).toEqual(all);
  });

  it('needs every word, in any order and any case', () => {
    expect(searchEpisodes(all, 'LAKE')).toEqual([lake, pills]);
    expect(searchEpisodes(all, 'lake pills')).toEqual([pills]);
    expect(searchEpisodes(all, 'lake cafe')).toEqual([]);
  });

  it('ignores accents and curly quotes', () => {
    expect(searchEpisodes(all, "cafe keeper's")).toEqual([cafe]);
  });

  it('finds a year', () => {
    expect(searchEpisodes(all, '2020')).toEqual([cafe, pills]);
  });
});

describe('groupByYear', () => {
  it('splits a sorted list into years, keeping the order', () => {
    expect(groupByYear(all)).toEqual([
      { year: '2021', episodes: [lake] },
      { year: '2020', episodes: [cafe, pills] },
    ]);
    expect(groupByYear([])).toEqual([]);
  });
});
