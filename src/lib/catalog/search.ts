/** Pure catalog search, shared by the server and the static demo so both return identical results. */
import { LOCALE } from '#lib/text.ts';
import type { Criteria } from './criteria.ts';
import { genresInUse, lettersInUse, matchesFilters } from './filters.ts';
import { authorLetter, normalize } from './format.ts';
import type { Book, SearchPage } from './types.ts';

export const PAGE_SIZE = 48;
const OPENING_SIZE = 50;

export type Wanted = Pick<Criteria, 'query' | 'filters'>;

export interface Catalog {
	books: readonly Book[];
	searchable: { book: Book; title: string; author: string; shelfMark: string }[];
	letters: string[];
	genres: string[];
	newest: Book[];
}

/** Only books currently available (not on loan) are indexed. */
export function indexBooks(all: readonly Book[]): Catalog {
	const books = all.filter((book) => book.dueBack === null);
	return {
		books,
		searchable: books.map((book) => ({
			book,
			title: normalize(book.title),
			author: normalize(book.author),
			shelfMark: `${authorLetter(book)} ${normalize(book.author.split(' ').at(-1) ?? '')} ${normalize(book.title)}`
		})),
		letters: [...lettersInUse(books)].filter(Boolean).toSorted(),
		genres: genresInUse(books),
		newest: books.toSorted((a, b) => b.addedAt.localeCompare(a.addedAt)).slice(0, OPENING_SIZE)
	};
}

/** Puts a shared link's book first when it is not already on the shelf. */
export function withBook(books: readonly Book[], all: readonly Book[], id: string | null): Book[] {
	const wanted = id === null ? undefined : all.find((book) => book.id === id);
	if (!wanted || books.some((book) => book.id === id)) return [...books];
	return [wanted, ...books];
}

/** Lower ranks first; -1 means no match. */
function relevance(title: string, author: string, query: string): number {
	if (title.startsWith(query)) return 0;
	if (title.includes(` ${query}`)) return 1;
	if (title.includes(query)) return 2;
	if (author.split(' ').some((part) => part.startsWith(query))) return 3;
	return author.includes(query) ? 4 : -1;
}

/** Sorted by relevance, then in shelf order (author surname, then title). */
export function searchIn(
	{ searchable }: Catalog,
	{ query, filters }: Wanted,
	offset = 0,
	limit = PAGE_SIZE
): SearchPage {
	const wanted = normalize(query);
	const hits = searchable
		.filter(({ book }) => matchesFilters(book, filters))
		.map((entry) => ({ ...entry, rank: wanted ? relevance(entry.title, entry.author, wanted) : 0 }))
		.filter(({ rank }) => rank >= 0)
		.toSorted((a, b) => a.rank - b.rank || a.shelfMark.localeCompare(b.shelfMark, LOCALE));
	return {
		books: hits.slice(offset, offset + limit).map(({ book }) => book),
		total: hits.length
	};
}
