/**
 * Tutto ciò che il sito dice, a vista e a voce, e i nomi che usa negli indirizzi. Questa è la versione inglese: per
 * un'altra lingua si cambia questo file, i generi (catalog/genres.ts) e il catalogo.
 */
import type { Book } from '#lib/catalog/types.ts';

export const LOCALE = 'en-GB';

const count = new Intl.NumberFormat(LOCALE);

export const LIBRARY = 'Larkmere Public Library';

/** I nomi dei parametri negli indirizzi. */
export const ADDRESS = {
	genre: 'genre',
	letter: 'letter',
	period: 'year',
	view: 'view',
	list: 'list',
	book: 'book'
};

export const TEXT = {
	title: `Catalogue — ${LIBRARY}`,
	description: `Find a book on the shelves of ${LIBRARY}.`,
	heading: `Catalogue of ${LIBRARY}`,
	shelf: 'Shelf',
	list: 'List',
	books: 'Books',
	showShelf: 'Show the shelf',
	showList: 'Show as a list',
	search: {
		label: 'Search by title or author',
		/** Dice anche cosa si ha davanti; dove non ci sta, resta l'etichetta. */
		invitation: 'Search your realistic 3D bookshelf by title or author'
	},
	results: {
		opening: 'The latest books to reach the library.',
		empty: 'The shelf is filling up: come back soon.',
		none: 'No books found. Ask at the desk and we will look for you.',
		found(total: number, shown: number, list: boolean): string {
			if (total === 1) return '1 book found.';
			const scroll = list ? 'scroll' : 'scroll the shelf';
			return `${count.format(total)} books found${shown < total ? ` — ${scroll} to see them all.` : '.'}`;
		}
	},
	filters: {
		name: 'Filters',
		all: 'All',
		allLetters: 'All letters',
		none: 'none active',
		reset: 'Clear filters',
		genre: 'Genre',
		letter: 'Author’s initial',
		period: 'Year of publication',
		before: (year: number): string => `Before ${String(year)}`,
		since: (year: number): string => `Since ${String(year)}`,
		authorsIn: (letter: string): string => `Authors in ${letter}`,
		surnamesIn: (letter: string): string => `Authors whose surname starts with ${letter}`,
		otherGenres: 'Others'
	},
	book: {
		open: 'Open the book',
		shut: 'Close the book',
		before: 'Previous page',
		after: 'Next page',
		close: 'Put the book back',
		/** Più autori di quanti il dorso ne può dire. */
		others: ' et al.'
	},
	card: { title: 'Title', author: 'Author', genre: 'Genre', year: 'Year', since: 'In the library since' },
	print: { exLibris: 'Ex libris' },
	/** Le aperture del libro, per chi le ascolta. */
	spreads: ({ title, author }: Book, card: string): string[] => [
		'Endpaper.',
		`Half title: ${title}.`,
		`Title page: ${title}, by ${author}.`,
		`Library card. ${card}. Ex libris: ${LIBRARY}.`,
		'Blank page.',
		'Blank page.'
	]
};
