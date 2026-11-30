import { describe, expect, it } from 'vitest';
import { searchCatalog } from '#lib/server/catalog.ts';
import { noFilters } from './filters.ts';
import { AUTHOR_SPACE, spineAuthor } from './spine-author.ts';
import { spineFor } from './spine.ts';

describe('spineAuthor', () => {
	it('leaves a short name on one line, at full size', () => {
		expect(spineAuthor('Italo Svevo', 4)).toStrictEqual({ lines: ['ITALO SVEVO'], size: 0.9 });
	});

	it('breaks a long name on two lines instead of cutting it', () => {
		const { lines } = spineAuthor('Johannes de Sacro Bosco', 5);
		expect(lines.join(' ')).toBe('JOHANNES DE SACRO BOSCO');
	});

	it('shortens like a typographer when even two lines are not enough', () => {
		const { lines } = spineAuthor(
			'Massimiliano Bartolomeo Castelnuovo Garfagnini de Villafranca, Anna Rossi',
			3
		);
		expect(lines.join(' ')).toBe('M. B. C. G. DE VILLAFRANCA E ALTRI');
	});

	it('never cuts a name and never leaves its space, for every book and every width', async () => {
		const { books } = await searchCatalog({ query: '', filters: noFilters() }, 0, 500);
		const long = [
			'Divertente Cucina n cucinare',
			'A'.repeat(60),
			'Gabriel José de la Concordia García Márquez'
		];
		for (const author of [...books.map((book) => book.author), ...long]) {
			for (const width of [2.9, spineFor({ id: author, title: 'Titolo', author }).width, 5.6]) {
				const { lines, size } = spineAuthor(author, width);
				expect(size, author).toBeGreaterThan(0);
				for (const line of lines) {
					expect(line).not.toMatch(/…|\.\.\./);
					expect(line.length * size * 0.72, author).toBeLessThanOrEqual(AUTHOR_SPACE + 0.001);
				}
			}
		}
	});
});
