import { LOCALE, TEXT } from '#lib/text.ts';
import type { Book } from './types.ts';

/** Endpaper, half title, title page (library card on its back), ex libris, blank leaf. */
export const LEAVES = 5;
export const SPREADS = LEAVES + 1;
/** Opening lands here, with the title page on the right. */
export const FIRST_SPREAD = 2;

const day = new Intl.DateTimeFormat(LOCALE, {
	day: 'numeric',
	month: 'long',
	year: 'numeric',
	timeZone: 'UTC'
});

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

/** The spread as text, for screen readers. */
export function spreadText(book: Book, turned: number): string {
	const card = cardRows(book)
		.map(([name, value]) => `${name}: ${value}`)
		.join('. ');
	return TEXT.spreads(book, card)[turned] ?? '';
}
