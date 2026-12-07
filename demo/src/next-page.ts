/** Replaces src/lib/catalog/next-page.ts: the demo has no server, so the browser answers. */
import type { Criteria } from '#lib/catalog/criteria.ts';
import { searchIn } from '#lib/catalog/search.ts';
import type { SearchPage } from '#lib/catalog/types.ts';
import { catalog } from './catalog.ts';

export async function nextPage(criteria: Criteria, from: number): Promise<SearchPage> {
	return searchIn(await catalog(), criteria, from);
}
