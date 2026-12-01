import * as v from 'valibot';
import { ADDRESS } from '#lib/text.ts';
import { ALL, FILTER_KEYS, FILTERS, noFilters, type FilterKey, type Filters } from './filters.ts';
import { genreName } from './types.ts';

/** Come si guardano i libri: lo scaffale (di partenza) o l'elenco. */
type View = 'shelf' | 'list';

/** Ricerca, filtri e vista: vivono nell'URL, così ogni scaffale si può condividere con un link. */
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

/** Legge l'URL accettando solo valori previsti: tutto il resto viene ignorato, non rifiutato. */
export function readCriteria(params: URLSearchParams): Criteria {
	const query = (params.get('q') ?? '')
		.replace(/\p{Cc}/gu, ' ')
		.trim()
		.slice(0, MAX_QUERY_LENGTH);
	const filters = noFilters();
	for (const key of FILTER_KEYS) {
		const value = params.get(PARAMS[key]);
		// Il genere può essere qualsiasi nome valido: l'elenco cresce con il catalogo.
		const valid = key === 'genre' ? v.is(genreName, value) : FILTERS[key].options.includes(value ?? '');
		if (value && valid) filters[key] = value;
	}
	return { query, filters, view: params.get(VIEW_PARAM) === LIST_VALUE ? 'list' : 'shelf' };
}

const BOOK_PARAM = ADDRESS.book;

/** Il libro aperto, se l'indirizzo ne nomina uno plausibile. */
export function readBook(params: URLSearchParams): string | null {
	const id = params.get(BOOK_PARAM);
	return id && /^[a-z0-9-]{1,40}$/.test(id) ? id : null;
}

/** L'indirizzo di un libro, sullo scaffale in cui lo si guarda. */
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
