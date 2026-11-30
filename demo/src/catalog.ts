/** Il catalogo finto, letto una volta dal browser. Stessa ricerca del sito (src/lib/catalog/search.ts). */
import { resolve } from '$app/paths';
import * as v from 'valibot';
import { withGenres } from '#lib/catalog/mock.ts';
import { indexBooks, type Catalog } from '#lib/catalog/search.ts';
import { bookSchema } from '#lib/catalog/types.ts';

const mockSchema = v.array(v.looseObject({ genre: v.nullable(v.string()) }));

async function load(): Promise<Catalog> {
	const response = await fetch(`${resolve('/')}books.json`);
	const books = v.parse(mockSchema, await response.json());
	return indexBooks(v.parse(v.array(bookSchema), books.map(withGenres)));
}

let loading: Promise<Catalog> | null = null;

export function catalog(): Promise<Catalog> {
	loading ??= load();
	return loading;
}
