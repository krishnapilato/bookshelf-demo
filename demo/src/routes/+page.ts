import type { LoadEvent } from '@sveltejs/kit';
import { hasCriteria, readCriteria } from '#lib/catalog/criteria.ts';
import { searchIn } from '#lib/catalog/search.ts';
import { catalog } from '../catalog.ts';
import type { PageData } from '../../../src/routes/$types';

/** Come src/routes/+page.server.ts, nel browser. */
export async function load({ url }: LoadEvent): Promise<PageData> {
	const criteria = readCriteria(url.searchParams);
	const all = await catalog();
	const shelf = hasCriteria(criteria) ? searchIn(all, criteria) : { books: all.newest, total: null };
	return { criteria, ...shelf, letters: all.letters, genres: all.genres };
}
