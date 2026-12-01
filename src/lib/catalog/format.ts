import type { Book } from './types.ts';

/** Minuscolo e senza accenti, per confrontare i testi nella ricerca. */
export function normalize(text: string): string {
	return text
		.toLowerCase()
		.normalize('NFD')
		.replace(/\p{Diacritic}/gu, '');
}

/** Come sugli scaffali veri: l'iniziale del cognome, cioè dell'ultima parola dell'autore. */
export function authorLetter(book: Book): string {
	const surname = book.author.trim().split(/\s+/).at(-1) ?? '';
	return normalize(surname).charAt(0).toUpperCase();
}
