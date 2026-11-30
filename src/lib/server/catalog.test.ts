import { describe, expect, it } from 'vitest';
import { noFilters } from '#lib/catalog/filters.ts';
import { authorLetter, normalize } from '#lib/catalog/format.ts';
import { catalogGenres, catalogLetters, openingShelf, searchCatalog } from './catalog.ts';
import { PAGE_SIZE } from '#lib/catalog/search.ts';

const everything = await searchCatalog({ query: '', filters: noFilters() }, 0, 20_000);
const books = everything.books;
const search = (query: string, offset = 0, limit = PAGE_SIZE) =>
	searchCatalog({ query, filters: noFilters() }, offset, limit);

describe('mock catalog', () => {
	it('shows only the 8,201 books that can be taken home now, never those on loan', () => {
		expect(everything.total).toBe(8_201);
		expect(new Set(books.map((b) => b.id)).size).toBe(8_201);
		for (const book of books) expect(book.dueBack, book.id).toBeNull();
		expect(books.some((book) => book.id === 'n-14')).toBe(false);
	});

	it('offers in the genre filter exactly the genres of the catalog, at most two per book', async () => {
		const offered = new Set(await catalogGenres());
		for (const book of books) {
			expect(book.genres.length, book.id).toBeLessThanOrEqual(1);
			for (const genre of book.genres) expect(offered).toContain(genre);
		}
	});

	it('uses real calendar dates', () => {
		for (const { dueBack, addedAt } of books) {
			for (const day of [dueBack, addedAt]) {
				if (day !== null) expect(new Date(`${day}T00:00:00Z`).toISOString().slice(0, 10)).toBe(day);
			}
		}
	});

	it('offers exactly the surname letters present in the catalog', async () => {
		expect(await catalogLetters()).toStrictEqual([...new Set(books.map(authorLetter))].toSorted());
	});
});

describe('openingShelf', () => {
	it('shows the 50 newest books, the newest first', async () => {
		const shelf = await openingShelf();
		const newest = books.toSorted((a, b) => b.addedAt.localeCompare(a.addedAt)).slice(0, 50);
		expect(shelf).toHaveLength(50);
		expect(shelf.map((b) => b.addedAt)).toStrictEqual(newest.map((b) => b.addedAt));
		expect(new Set(shelf.map((b) => b.id)).size).toBe(50);
	});
});

describe('searchCatalog', () => {
	it('ignores accents and case, in title and author', async () => {
		const { books: found } = await search('CALO');
		expect(found.map((b) => b.title)).toContain('Le feste patronali');
		for (const book of found) expect(normalize(`${book.title} ${book.author}`)).toContain('calo');
	});

	it('puts titles that start with the words first, then title matches, then authors', async () => {
		const { books: found } = await search('ritorno', 0, 2000);
		const firstAuthorOnly = found.findIndex((b) => !normalize(b.title).includes('ritorno'));
		const lastTitleMatch = found.findLastIndex((b) => normalize(b.title).includes('ritorno'));
		expect(normalize(found[0]?.title ?? '')).toMatch(/^ritorno/);
		if (firstAuthorOnly !== -1) expect(lastTitleMatch).toBeLessThan(firstAuthorOnly);
	});

	it('pages through every result exactly once', async () => {
		const { total } = await search('il');
		expect(total).toBeGreaterThan(PAGE_SIZE * 3);
		const seen = new Set<string>();
		for (let offset = 0; offset < total; offset += PAGE_SIZE) {
			const page = await search('il', offset);
			expect(page.total).toBe(total);
			for (const book of page.books) seen.add(book.id);
		}
		expect(seen.size).toBe(total);
	});

	it('orders filter-only results like a real shelf: surname, then title', async () => {
		const { books: shelf } = await searchCatalog(
			{ query: '', filters: { ...noFilters(), letter: 'C' } },
			0,
			500
		);
		const surnames = shelf.map((b) => normalize(b.author.split(' ').at(-1) ?? ''));
		expect(surnames).toStrictEqual(surnames.toSorted((a, b) => a.localeCompare(b, 'it')));
		for (const book of shelf) expect(authorLetter(book)).toBe('C');
	});

	it('returns nothing, not everything, for text that matches no book', async () => {
		expect(await search('zzzzqqq')).toStrictEqual({ books: [], total: 0 });
	});
});
