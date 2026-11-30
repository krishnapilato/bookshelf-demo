import { describe, expect, it } from 'vitest';
import { genreFamilies } from './genres.ts';

describe('genreFamilies', () => {
	it('offers every genre of the library once, whatever the catalog holds', () => {
		const all = genreFamilies([]).flatMap(({ genres }) => genres);
		expect(all).toContain('Narrativa');
		expect(all).toContain('Viaggi');
		expect(new Set(all).size).toBe(all.length);
	});

	it('keeps a genre nobody foresaw, at the end', () => {
		expect(genreFamilies(['Narrativa', 'Numismatica']).at(-1)).toStrictEqual({
			name: 'Altri',
			genres: ['Numismatica']
		});
	});
});
