import * as v from 'valibot';

/** Un nome di genere: parole e spazi, mai codice. L'elenco non è fisso: cresce con il catalogo. */
export const genreName = v.pipe(
	v.string(),
	v.minLength(1),
	v.maxLength(40),
	v.regex(/^[\p{L}\p{M}' .&-]+$/u)
);

/** Un libro del catalogo. Lo schema valida i dati in ingresso (Supabase, o il JSON finto per sviluppo e test). */
export const bookSchema = v.object({
	id: v.pipe(v.string(), v.regex(/^[a-z0-9-]{1,40}$/)),
	title: v.pipe(v.string(), v.minLength(1), v.maxLength(200)),
	author: v.pipe(v.string(), v.minLength(1), v.maxLength(120)),
	/** Fino a due generi, ricavati dalle fonti o scelti dalla biblioteca; possono mancare. */
	genres: v.pipe(v.array(genreName), v.maxLength(1)),
	/** Anno di edizione, se le fonti lo conoscono. */
	year: v.nullable(v.pipe(v.number(), v.integer(), v.minValue(1450), v.maxValue(2100))),
	/** Data di rientro (`YYYY-MM-DD`) se il libro è in prestito, altrimenti `null`. */
	dueBack: v.nullable(v.pipe(v.string(), v.isoDate())),
	/** Quando la biblioteca l'ha messo a catalogo: decide i "nuovi arrivi". */
	addedAt: v.pipe(v.string(), v.isoDate()),
	/** Segnalato dalla biblioteca: può comparire tra i consigliati all'apertura. */
	recommended: v.boolean()
});

/** La risposta di una ricerca: una pagina di libri e quanti sono in tutto. */
export const searchPageSchema = v.object({
	books: v.array(bookSchema),
	total: v.pipe(v.number(), v.integer(), v.minValue(0))
});

export type SearchPage = v.InferOutput<typeof searchPageSchema>;

export type Book = v.InferOutput<typeof bookSchema>;
