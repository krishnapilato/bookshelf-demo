/**
 * La ricerca nel catalogo: solo conti, niente rete. La usano il server e la dimostrazione senza server (`demo/`),
 * quindi trovano le stesse cose nello stesso ordine.
 */
import { LOCALE } from '#lib/text.ts';
import type { Criteria } from './criteria.ts';
import { genresInUse, lettersInUse, matchesFilters } from './filters.ts';
import { authorLetter, normalize } from './format.ts';
import type { Book, SearchPage } from './types.ts';

export const PAGE_SIZE = 48;
/** All'apertura: gli ultimi libri arrivati in biblioteca. */
const OPENING_SIZE = 50;

export type Wanted = Pick<Criteria, 'query' | 'filters'>;

export interface Catalog {
	books: readonly Book[];
	searchable: { book: Book; title: string; author: string; shelfMark: string }[];
	letters: string[];
	genres: string[];
	newest: Book[];
}

/** Pronto per la ricerca: solo i libri che si possono prendere adesso. */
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

/** Lo scaffale, con il libro di un link condiviso: se non c'è già, sta per primo. */
export function withBook(books: readonly Book[], all: readonly Book[], id: string | null): Book[] {
	const wanted = id === null ? undefined : all.find((book) => book.id === id);
	if (!wanted || books.some((book) => book.id === id)) return [...books];
	return [wanted, ...books];
}

/** Più basso è, più il libro sta in alto nei risultati. */
function relevance(title: string, author: string, query: string): number {
	if (title.startsWith(query)) return 0;
	if (title.includes(` ${query}`)) return 1;
	if (title.includes(query)) return 2;
	if (author.split(' ').some((part) => part.startsWith(query))) return 3;
	return author.includes(query) ? 4 : -1;
}

/**
 * Cerca in tutto il catalogo. Con un testo: ordinati per pertinenza.
 * Solo con i filtri: nell'ordine di uno scaffale vero, per cognome dell'autore e poi titolo.
 */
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
