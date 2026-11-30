/**
 * Accesso ai dati del catalogo. Con Supabase configurato legge il catalogo vero con la chiave pubblica (solo
 * lettura, decidono le regole del database); senza, usa `mock/books.json` (10.000 libri finti) per sviluppo e test. Pagine e componenti non sanno quale dei due stanno usando.
 * Sullo scaffale ci sono solo i libri che si possono prendere adesso: quelli in prestito non si vedono.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import * as v from 'valibot';
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from '$app/env/private';
import { indexBooks, searchIn, withBook, type Catalog, type Wanted } from '#lib/catalog/search.ts';
import { withGenres } from '#lib/catalog/mock.ts';
import { bookSchema, type Book, type SearchPage } from '#lib/catalog/types.ts';
import mockBooks from './mock/books.json';

/** Il catalogo si rilegge al massimo una volta al minuto: un libro nuovo compare entro un minuto. */
const CACHE_MS = 60_000;
/** PostgREST risponde al massimo con 1.000 righe alla volta. */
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

/** Tutti i libri pronti: quelli che l'app sta ancora completando non si mostrano ai lettori. */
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

/** Validato una volta (il finto) o al massimo una volta al minuto (Supabase). */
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
		// Un errore non resta in memoria: la prossima richiesta riprova.
		loading.catch(() => {
			if (cached?.catalog === loading) cached = null;
		});
		cached = { at: Date.now(), catalog: loading };
	}
	return cached.catalog;
}

/** All'apertura: gli ultimi 50 libri arrivati, dal più recente. */
export async function openingShelf(): Promise<Book[]> {
	return (await catalog()).newest;
}

export async function searchCatalog(criteria: Wanted, offset?: number, limit?: number): Promise<SearchPage> {
	return searchIn(await catalog(), criteria, offset, limit);
}

/** Con il libro di un link condiviso, se è a catalogo. */
export async function shelfWithBook(books: readonly Book[], id: string | null): Promise<Book[]> {
	return id === null ? [...books] : withBook(books, (await catalog()).books, id);
}

export async function catalogLetters(): Promise<string[]> {
	return (await catalog()).letters;
}

/** I generi del catalogo, per il filtro "Genere". */
export async function catalogGenres(): Promise<string[]> {
	return (await catalog()).genres;
}
