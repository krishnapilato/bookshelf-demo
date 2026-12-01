import { describe, expect, it } from 'vitest';
import { genreFamilies } from './genres.ts';

describe('genreFamilies', () => {
	it('offers every genre of the library once, whatever the catalog holds', () => {
		const all = genreFamilies([]).flatMap(({ genres }) => genres);
		expect(all).toContain('Fiction');
		expect(all).toContain('Travel');
		expect(new Set(all).size).toBe(all.length);
	});

	it('keeps a genre nobody foresaw, at the end', () => {
		expect(genreFamilies(['Fiction', 'Numismatics']).at(-1)).toStrictEqual({
			name: 'Others',
			genres: ['Numismatics']
		});
	});
});
