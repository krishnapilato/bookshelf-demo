import { describe, expect, it } from 'vitest';
import { activeFilterLabels, FILTERS, lettersInUse, matchesFilters, noFilters } from './filters.ts';
import type { Book } from './types.ts';

const book = (overrides: Partial<Book>): Book => ({
	id: 'x-01',
	title: 'La sarta di Adrione',
	author: 'Cinzia Carè',
	genres: ['Narrativa'],
	year: 2016,
	dueBack: null,
	addedAt: '2020-01-01',
	recommended: false,
	...overrides
});

describe('matchesFilters', () => {
	it('puts the period boundaries in the right bucket', () => {
		const before = { ...noFilters(), period: 'Prima del 1990' };
		const nineties = { ...noFilters(), period: '1990–1999' };
		expect(matchesFilters(book({ year: 1989 }), before)).toBe(true);
		expect(matchesFilters(book({ year: 1990 }), before)).toBe(false);
		expect(matchesFilters(book({ year: 1990 }), nineties)).toBe(true);
		expect(matchesFilters(book({ year: 1999 }), nineties)).toBe(true);
		expect(matchesFilters(book({ year: 2000 }), nineties)).toBe(false);
	});

	it('requires every active filter at the same time', () => {
		const filters = { genre: 'Cucina', letter: 'C', period: 'Dal 2020' };
		expect(matchesFilters(book({ genres: ['Storia', 'Cucina'], year: 2021 }), filters)).toBe(true);
		expect(matchesFilters(book({ genres: ['Cucina'], year: 2019 }), filters)).toBe(false);
		expect(matchesFilters(book({ genres: ['Storia'], year: 2021 }), filters)).toBe(false);
		expect(matchesFilters(book({ genres: ['Cucina'], year: 2021, author: 'Ada Rossi' }), filters)).toBe(
			false
		);
	});

	it('has no availability filter: on the shelf every book can be taken home', () => {
		expect(Object.keys(FILTERS)).toStrictEqual(['genre', 'letter', 'period']);
	});

	it('shelves by the initial of the surname, ignoring accents and first names', () => {
		const inC = { ...noFilters(), letter: 'C' };
		expect(matchesFilters(book({ author: 'Cinzia Carè' }), inC)).toBe(true);
		expect(matchesFilters(book({ author: 'Archivio Comunale' }), inC)).toBe(true);
		expect(matchesFilters(book({ author: 'Carla Rossi' }), inC)).toBe(false);
		expect(matchesFilters(book({ author: 'Émile Àlvarez' }), { ...noFilters(), letter: 'A' })).toBe(true);
	});

	it('offers every period that a filter can produce, with no gaps between them', () => {
		const periods = FILTERS.period.options.slice(1);
		for (let year = 1450; year <= 2100; year++) {
			const hits = periods.filter((period) => matchesFilters(book({ year }), { ...noFilters(), period }));
			expect(hits, String(year)).toHaveLength(1);
		}
	});
});

describe('activeFilterLabels', () => {
	it('lists only the filters in use, in menu order', () => {
		expect(activeFilterLabels(noFilters())).toStrictEqual([]);
		expect(activeFilterLabels({ genre: 'Storia', letter: 'M', period: 'Dal 2020' })).toStrictEqual([
			'Storia',
			'Autori in M',
			'Dal 2020'
		]);
	});
});

describe('lettersInUse', () => {
	it('lists exactly the surname initials present on the shelf', () => {
		const shelf = [
			book({ author: 'Cinzia Carè' }),
			book({ author: 'Ida Reale' }),
			book({ author: 'Pro Loco' })
		];
		expect([...lettersInUse(shelf)].toSorted()).toStrictEqual(['C', 'L', 'R']);
	});
});
