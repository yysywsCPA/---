import { describe, expect, it } from 'vitest';
import { isNameTaken, nextSort, priceLabel, reorderList, sortBySort } from '@/domain/priceTree';

const list = [
  { id: 'a', name: 'A', sort: 2 },
  { id: 'b', name: 'B', sort: 1 },
  { id: 'c', name: 'C', sort: 3 },
];

describe('priceTree', () => {
  it('sorts by sort ascending', () => {
    expect(sortBySort(list).map((x) => x.id)).toEqual(['b', 'a', 'c']);
  });

  it('moves items up/down and resequences sort', () => {
    const up = reorderList(list, 'a', -1);
    expect(sortBySort(up).map((x) => [x.id, x.sort])).toEqual([
      ['a', 1],
      ['b', 2],
      ['c', 3],
    ]);
    const down = reorderList(list, 'b', 1);
    expect(sortBySort(down).map((x) => x.id)).toEqual(['a', 'b', 'c']);
  });

  it('does nothing at boundary and returns continuous sorts', () => {
    const up = reorderList(list, 'b', -1);
    expect(sortBySort(up).map((x) => [x.id, x.sort])).toEqual([
      ['b', 1],
      ['a', 2],
      ['c', 3],
    ]);
    const missing = reorderList(list, 'zzz', 1);
    expect(missing.every((x, i) => x.sort === i + 1)).toBe(true);
  });

  it('computes next sort and name uniqueness', () => {
    expect(nextSort([])).toBe(1);
    expect(nextSort(list)).toBe(4);
    expect(isNameTaken(list, 'a')).toBe(true);
    expect(isNameTaken(list, ' a ')).toBe(true);
    expect(isNameTaken(list, 'a', 'a')).toBe(false);
    expect(isNameTaken(list, 'd')).toBe(false);
  });

  it('labels prices by type', () => {
    expect(priceLabel({ priceType: 'fixed', price: 1234, minPrice: null, maxPrice: null })).toBe('¥12.34');
    expect(priceLabel({ priceType: 'range', price: null, minPrice: 1000, maxPrice: 2500 })).toBe('¥10.00–¥25.00');
    expect(priceLabel({ priceType: 'free', price: null, minPrice: null, maxPrice: null })).toBe('免费');
  });
});
