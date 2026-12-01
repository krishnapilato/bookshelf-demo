/** Le prime pagine di un libro: cosa c'è scritto, anche per chi le ascolta. Solo quello che la biblioteca sa davvero. */
import { LOCALE, TEXT } from '#lib/text.ts';
import type { Book } from './types.ts';

/** Guardia, occhietto, frontespizio (con la scheda sul retro), ex libris, e un foglio bianco. */
export const LEAVES = 5;
/** Le aperture: nessuna pagina girata, una, due… */
export const SPREADS = LEAVES + 1;
/** Aprendolo si arriva qui: il frontespizio a destra. */
export const FIRST_SPREAD = 2;

const day = new Intl.DateTimeFormat(LOCALE, {
	day: 'numeric',
	month: 'long',
	year: 'numeric',
	timeZone: 'UTC'
});

/** Le righe della scheda, sul retro del frontespizio. */
export function cardRows({ title, author, genres, year, addedAt }: Book): [string, string][] {
	const rows: [string, string | undefined][] = [
		[TEXT.card.title, title],
		[TEXT.card.author, author],
		[TEXT.card.genre, genres[0]],
		[TEXT.card.year, year === null ? undefined : String(year)],
		[TEXT.card.since, day.format(new Date(`${addedAt}T00:00:00Z`))]
	];
	return rows.flatMap(([name, value]): [string, string][] => (value ? [[name, value]] : []));
}

/** L'apertura, a parole. */
export function spreadText(book: Book, turned: number): string {
	const card = cardRows(book)
		.map(([name, value]) => `${name}: ${value}`)
		.join('. ');
	return TEXT.spreads(book, card)[turned] ?? '';
}
