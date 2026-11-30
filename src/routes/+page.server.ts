import { hasCriteria, readBook, readCriteria } from '#lib/catalog/criteria.ts';
import {
	catalogGenres,
	catalogLetters,
	openingShelf,
	searchCatalog,
	shelfWithBook
} from '#lib/server/catalog.ts';
import type { PageServerLoad } from './$types';

/** Senza ricerca né filtri: lo scaffale d'apertura. Altrimenti la prima pagina dei risultati. */
export const load: PageServerLoad = async ({ url }) => {
	const criteria = readCriteria(url.searchParams);
	const shelf = hasCriteria(criteria)
		? await searchCatalog(criteria)
		: { books: await openingShelf(), total: null };
	const linked = readBook(url.searchParams);
	return {
		criteria,
		linked,
		total: shelf.total,
		books: await shelfWithBook(shelf.books, linked),
		letters: await catalogLetters(),
		genres: await catalogGenres()
	};
};
