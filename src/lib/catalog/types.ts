import * as v from 'valibot';

export const genreName = v.pipe(
	v.string(),
	v.minLength(1),
	v.maxLength(40),
	v.regex(/^[\p{L}\p{M}' .&-]+$/u)
);

/** Validates incoming data, from Supabase or the mock JSON. */
export const bookSchema = v.object({
	id: v.pipe(v.string(), v.regex(/^[a-z0-9-]{1,40}$/)),
	title: v.pipe(v.string(), v.minLength(1), v.maxLength(200)),
	author: v.pipe(v.string(), v.minLength(1), v.maxLength(120)),
	genres: v.pipe(v.array(genreName), v.maxLength(1)),
	year: v.nullable(v.pipe(v.number(), v.integer(), v.minValue(1450), v.maxValue(2100))),
	/** `YYYY-MM-DD` while on loan. */
	dueBack: v.nullable(v.pipe(v.string(), v.isoDate())),
	addedAt: v.pipe(v.string(), v.isoDate()),
	recommended: v.boolean()
});

export const searchPageSchema = v.object({
	books: v.array(bookSchema),
	total: v.pipe(v.number(), v.integer(), v.minValue(0))
});

export type SearchPage = v.InferOutput<typeof searchPageSchema>;

export type Book = v.InferOutput<typeof bookSchema>;
