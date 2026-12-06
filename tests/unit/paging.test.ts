import { describe, expect, it } from 'vitest';
import { chunkOffset, pageCount, pageNumbers, ROWS_PER_PAGE, SERVER_CHUNK } from '../../src/lib/admin';

describe('admin table paging', () => {
  it('20 rows a page inside 200-row server chunks', () => {
    expect(ROWS_PER_PAGE).toBe(20);
    expect(SERVER_CHUNK).toBe(200);
    expect(chunkOffset(0)).toBe(0);
    expect(chunkOffset(9)).toBe(0);
    expect(chunkOffset(10)).toBe(200);
    expect(chunkOffset(25)).toBe(400);
    expect(chunkOffset(-3)).toBe(0);
  });
  it('page count is at least 1', () => {
    expect(pageCount(0)).toBe(1);
    expect(pageCount(20)).toBe(1);
    expect(pageCount(21)).toBe(2);
    expect(pageCount(148)).toBe(8);
  });
  it('page buttons: first, last, neighbours, gaps', () => {
    expect(pageNumbers(0, 1)).toEqual([0]);
    expect(pageNumbers(0, 3)).toEqual([0, 1, 2]);
    expect(pageNumbers(0, 8)).toEqual([0, 1, null, 7]);
    expect(pageNumbers(4, 8)).toEqual([0, null, 3, 4, 5, 6, 7]);
    expect(pageNumbers(2, 8)).toEqual([0, 1, 2, 3, null, 7]);
    expect(pageNumbers(7, 8)).toEqual([0, null, 6, 7]);
  });
});
