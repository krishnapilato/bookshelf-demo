/** Fetches further result pages while scrolling. The static demo swaps this module out. */
import { resolve } from '$app/paths';
import * as v from 'valibot';
import { writeCriteria, type Criteria } from './criteria.ts';
import { searchPageSchema, type SearchPage } from './types.ts';

export async function nextPage(criteria: Criteria, from: number): Promise<SearchPage> {
	const params = writeCriteria(criteria);
	params.set('from', String(from));
	const response = await fetch(`${resolve('/books')}?${params.toString()}`);
	if (!response.ok) throw new Error(`Next page failed: ${String(response.status)}`);
	return v.parse(searchPageSchema, await response.json());
}
