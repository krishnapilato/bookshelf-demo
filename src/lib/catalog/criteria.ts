import * as v from 'valibot';
import { ADDRESS } from '#lib/text.ts';
import { ALL, FILTER_KEYS, FILTERS, noFilters, type FilterKey, type Filters } from './filters.ts';
import { genreName } from './types.ts';

type View = 'shelf' | 'list';

/** Lives in the URL so that every shelf can be shared as a link. */
export interface Criteria {
	query: string;
	filters: Filters;
	view: View;
}

const VIEW_PARAM = ADDRESS.view;
const LIST_VALUE = ADDRESS.list;

const MAX_QUERY_LENGTH = 80;

const PARAMS: Record<FilterKey, string> = {
	genre: ADDRESS.genre,
	letter: ADDRESS.letter,
	period: ADDRESS.period
};

/** Unknown values are ignored rather than rejected. */
export function readCriteria(params: URLSearchParams): Criteria {
	const query = (params.get('q') ?? '')
		.replace(/\p{Cc}/gu, ' ')
		.trim()
		.slice(0, MAX_QUERY_LENGTH);
	const filters = noFilters();
	for (const key of FILTER_KEYS) {
		const value = params.get(PARAMS[key]);
		// Genres are open-ended: the list grows with the catalog.
		const valid = key === 'genre' ? v.is(genreName, value) : FILTERS[key].options.includes(value ?? '');
		if (value && valid) filters[key] = value;
	}
	return { query, filters, view: params.get(VIEW_PARAM) === LIST_VALUE ? 'list' : 'shelf' };
}

const BOOK_PARAM = ADDRESS.book;

export function readBook(params: URLSearchParams): string | null {
	const id = params.get(BOOK_PARAM);
	return id && /^[a-z0-9-]{1,40}$/.test(id) ? id : null;
}

export function bookParams(criteria: Criteria, id: string): string {
	const params = writeCriteria(criteria);
	params.set(BOOK_PARAM, id);
	return params.toString();
}

export function writeCriteria({ query, filters, view }: Criteria): URLSearchParams {
	const params = new URLSearchParams();
	if (query) params.set('q', query);
	for (const key of FILTER_KEYS) if (filters[key] !== ALL) params.set(PARAMS[key], filters[key]);
	if (view === 'list') params.set(VIEW_PARAM, LIST_VALUE);
	return params;
}

export function hasCriteria({ query, filters }: Pick<Criteria, 'query' | 'filters'>): boolean {
	return query !== '' || FILTER_KEYS.some((key) => filters[key] !== ALL);
}
