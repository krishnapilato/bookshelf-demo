/**
 * Catalog data source: Supabase (read-only publishable key, access enforced by database policies) when configured,
 * otherwise `mock/books.json`. Callers never know which one they get.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import * as v from 'valibot';
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from '$app/env/private';
import { indexBooks, searchIn, withBook, type Catalog, type Wanted } from '#lib/catalog/search.ts';
import { withGenres } from '#lib/catalog/mock.ts';
import { bookSchema, type Book, type SearchPage } from '#lib/catalog/types.ts';
import mockBooks from './mock/books.json';

const CACHE_MS = 60_000;
/** PostgREST's row limit per request. */
const DB_PAGE = 1000;

const db: SupabaseClient | null =
	SUPABASE_URL && SUPABASE_PUBLISHABLE_KEY
		? createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } })
		: null;

const row = v.object({
	id: v.number(),
	title: v.string(),
	authors: v.array(v.string()),
	genres: v.array(v.string()),
	year: v.nullable(v.number()),
	due_back: v.nullable(v.string()),
	added_at: v.string(),
	recommended: v.boolean()
});

function toBook(raw: v.InferOutput<typeof row>): Book {
	return v.parse(bookSchema, {
		id: String(raw.id),
		title: raw.title,
		author: raw.authors.join(', '),
		genres: raw.genres.slice(0, 1),
		year: raw.year,
		dueBack: raw.due_back,
		addedAt: raw.added_at.slice(0, 10),
		recommended: raw.recommended
	});
}

/** Skips books the admin app is still completing. */
async function loadFromDatabase(client: SupabaseClient): Promise<Book[]> {
	const books: Book[] = [];
	for (let from = 0; ; from += DB_PAGE) {
		const { data, error } = await client
			.from('books')
			.select('id, title, authors, genres, year, due_back, added_at, recommended')
			.neq('status', 'completing')
			.order('id')
			.range(from, from + DB_PAGE - 1);
		if (error) throw new Error(`Supabase: ${error.message}`);
		const rows = v.parse(v.array(row), data);
		books.push(...rows.map(toBook));
		if (rows.length < DB_PAGE) return books;
	}
}

let cached: { at: number; catalog: Promise<Catalog> } | null = null;

function catalog(): Promise<Catalog> {
	if (!db) {
		cached ??= {
			at: 0,
			catalog: Promise.resolve(indexBooks(v.parse(v.array(bookSchema), mockBooks.map(withGenres))))
		};
		return cached.catalog;
	}
	if (!cached || Date.now() - cached.at > CACHE_MS) {
		const loading = loadFromDatabase(db).then(indexBooks);
		// Never cache a failure: the next request retries.
		loading.catch(() => {
			if (cached?.catalog === loading) cached = null;
		});
		cached = { at: Date.now(), catalog: loading };
	}
	return cached.catalog;
}

export async function openingShelf(): Promise<Book[]> {
	return (await catalog()).newest;
}

export async function searchCatalog(criteria: Wanted, offset?: number, limit?: number): Promise<SearchPage> {
	return searchIn(await catalog(), criteria, offset, limit);
}

export async function shelfWithBook(books: readonly Book[], id: string | null): Promise<Book[]> {
	return id === null ? [...books] : withBook(books, (await catalog()).books, id);
}

export async function catalogLetters(): Promise<string[]> {
	return (await catalog()).letters;
}

export async function catalogGenres(): Promise<string[]> {
	return (await catalog()).genres;
}
