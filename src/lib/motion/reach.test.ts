import { describe, expect, it } from 'vitest';
import { reachFrom } from './reach.ts';

const shelf = Array.from({ length: 50 }, () => 50);

describe('reachFrom', () => {
	it('fills a wide screen, however many books that takes', () => {
		expect(reachFrom(shelf, 0, { ahead: 2200, behind: 300, rows: 12 })).toStrictEqual([0, 44]);
		expect(reachFrom(shelf, 10, { ahead: 1000, behind: 300, rows: 12 })).toStrictEqual([4, 30]);
	});

	it('brings enough books for the list when few fit on the shelf', () => {
		expect(reachFrom(shelf, 0, { ahead: 400, behind: 300, rows: 14 })).toStrictEqual([0, 14]);
	});

	it('at the end of the shelf fills the room left with the books before', () => {
		expect(reachFrom(shelf, 45, { ahead: 1000, behind: 300, rows: 12 })).toStrictEqual([24, 50]);
	});
});
