/** Le pagine successive dei risultati, chieste al server mentre si scorre. La dimostrazione la sostituisce. */
import { resolve } from '$app/paths';
import * as v from 'valibot';
import { writeCriteria, type Criteria } from './criteria.ts';
import { searchPageSchema, type SearchPage } from './types.ts';

export async function nextPage(criteria: Criteria, from: number): Promise<SearchPage> {
	const params = writeCriteria(criteria);
	params.set('da', String(from));
	const response = await fetch(`${resolve('/libri')}?${params.toString()}`);
	return v.parse(searchPageSchema, await response.json());
}
