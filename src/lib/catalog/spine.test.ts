import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { searchCatalog } from '#lib/server/catalog.ts';
import { noFilters } from './filters.ts';
import { spineFor } from './spine.ts';

const { books } = await searchCatalog({ query: '', filters: noFilters() }, 0, 100);
const tokens = readFileSync(new URL('../styles/material.css', import.meta.url), 'utf8');

function resolveColor(cssValue: string): string {
	const name = /^var\((--[\w-]+)\)$/.exec(cssValue)?.[1];
	const hex = name ? new RegExp(`${name}:\\s*(#[0-9a-f]{6})`, 'i').exec(tokens)?.[1] : undefined;
	if (!hex) throw new Error(`Colore non risolto: ${cssValue}`);
	return hex;
}

function luminance(hex: string): number {
	const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => {
		const c = parseInt(hex.slice(i, i + 2), 16) / 255;
		return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
	const [light, dark] = [luminance(a), luminance(b)].toSorted((x, y) => y - x);
	return ((light ?? 0) + 0.05) / ((dark ?? 0) + 0.05);
}

describe('spineFor', () => {
	it('gives the same book the same spine every time', () => {
		for (const book of books) {
			expect(spineFor(book)).toStrictEqual(spineFor({ ...book }));
		}
	});

	it('does not depend on the other books on the shelf', () => {
		const alone = books.map((book) => spineFor(book));
		const reversed = books
			.toReversed()
			.map((book) => spineFor(book))
			.toReversed();
		expect(reversed).toStrictEqual(alone);
	});

	it('keeps titles inside the readable size range', () => {
		for (const book of books) {
			const { titleSize, width } = spineFor(book);
			expect(titleSize, book.title).toBeGreaterThanOrEqual(0.9);
			expect(titleSize, book.title).toBeLessThanOrEqual(1.55);
			expect(width, book.title).toBeGreaterThanOrEqual(2.9);
			expect(width, book.title).toBeLessThanOrEqual(5.6);
		}
	});

	it('wraps the title on two lines only on wide spines with long titles', () => {
		for (const book of books) {
			const { titleLines, width } = spineFor(book);
			if (titleLines === 2) {
				expect(width, book.title).toBeGreaterThanOrEqual(3.2);
				expect(book.title.length, book.title).toBeGreaterThan(12);
			}
		}
	});

	it('prints titles with WCAG AA contrast (4.5:1) on every palette a spine can get', () => {
		const anyBook = (i: number) => ({ id: `id-${i.toString()}`, title: 'Titolo', author: 'Autore' });
		const palettes = new Set(
			Array.from({ length: 2000 }, (_, i) => spineFor(anyBook(i))).map(
				(s) => `${s.foreground}|${s.background}|${s.accent}|${s.ribbon}`
			)
		);
		expect(palettes.size).toBe(10);
		for (const palette of palettes) {
			const [foreground = '', background = ''] = palette.split('|');
			const ratio = contrast(resolveColor(foreground), resolveColor(background));
			expect(ratio, `${foreground} su ${background}`).toBeGreaterThanOrEqual(4.5);
		}
	});
});

describe('spine cloths', () => {
	it('keep the rule visible on its cloth (3:1, the WCAG minimum for graphics)', () => {
		const anyBook = (i: number) => ({ id: `id-${i.toString()}`, title: 'Titolo', author: 'Autore' });
		const pairs = new Set(
			Array.from({ length: 2000 }, (_, i) => spineFor(anyBook(i))).map((s) => `${s.accent}|${s.background}`)
		);
		for (const pair of pairs) {
			const [accent = '', background = ''] = pair.split('|');
			const ratio = contrast(resolveColor(accent), resolveColor(background));
			expect(ratio, `${accent} su ${background}`).toBeGreaterThanOrEqual(3);
		}
	});
});
