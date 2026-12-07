import type { LoadEvent } from '@sveltejs/kit';
import { hasCriteria, readBook, readCriteria } from '#lib/catalog/criteria.ts';
import { searchIn, withBook } from '#lib/catalog/search.ts';
import { catalog, opening } from '../catalog.ts';
import type { PageData } from '../../../src/routes/$types';

/** Client-side equivalent of src/routes/+page.server.ts. */
export async function load({ url, fetch }: LoadEvent): Promise<PageData> {
	const criteria = readCriteria(url.searchParams);
	const linked = readBook(url.searchParams);
	if (!hasCriteria(criteria) && linked === null) {
		const { books, letters, genres } = await opening(fetch);
		return { criteria, linked, books, total: null, letters, genres };
	}
	const all = await catalog(fetch);
	const shelf = hasCriteria(criteria) ? searchIn(all, criteria) : { books: all.newest, total: null };
	return {
		criteria,
		linked,
		total: shelf.total,
		books: withBook(shelf.books, all.books, linked),
		letters: all.letters,
		genres: all.genres
	};
}
