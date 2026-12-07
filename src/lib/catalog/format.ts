import type { Book } from './types.ts';

/** Lowercase, without diacritics. */
export function normalize(text: string): string {
	return text
		.toLowerCase()
		.normalize('NFD')
		.replace(/\p{Diacritic}/gu, '');
}

/** Shelved by surname initial, taken as the last word of the author. */
export function authorLetter(book: Book): string {
	const surname = book.author.trim().split(/\s+/).at(-1) ?? '';
	return normalize(surname).charAt(0).toUpperCase();
}
