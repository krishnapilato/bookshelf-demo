/**
 * The mock catalog, loaded in the browser. Only the opening shelf ships up front; the rest loads when idle or on the
 * first search, and is searched with the same code as the server (src/lib/catalog/search.ts).
 */
import { resolve } from '$app/paths';
import * as v from 'valibot';
import { withGenres } from '#lib/catalog/mock.ts';
import { indexBooks, type Catalog } from '#lib/catalog/search.ts';
import { bookSchema } from '#lib/catalog/types.ts';

const mockSchema = v.array(v.looseObject({ genre: v.nullable(v.string()) }));
const openingSchema = v.object({
	books: v.array(bookSchema),
	letters: v.array(v.string()),
	genres: v.array(v.string())
});

type Opening = v.InferOutput<typeof openingSchema>;

type Fetch = typeof fetch;

async function read(file: string, get: Fetch): Promise<unknown> {
	const response = await get(`${resolve('/')}${file}`);
	if (!response.ok) throw new Error(`${file}: ${String(response.status)}`);
	return response.json();
}

let whole: Promise<Catalog> | null = null;
let first: Promise<Opening> | null = null;

export function catalog(get: Fetch = fetch): Promise<Catalog> {
	whole ??= read('books.json', get).then((json) =>
		indexBooks(v.parse(v.array(bookSchema), v.parse(mockSchema, json).map(withGenres)))
	);
	// Never cache a failed fetch: the next search retries.
	whole.catch(() => {
		whole = null;
	});
	return whole;
}

/** The opening shelf; afterwards the full catalog is prefetched so the first search finds it ready. */
export function opening(get: Fetch): Promise<Opening> {
	first ??= read('opening.json', get).then((json) => v.parse(openingSchema, json));
	first.then(
		() => setTimeout(() => void catalog().catch(() => undefined), 2500),
		() => {
			first = null;
		}
	);
	return first;
}
