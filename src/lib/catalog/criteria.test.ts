import { describe, expect, it } from 'vitest';
import { hasCriteria, readCriteria, writeCriteria } from './criteria.ts';
import { noFilters } from './filters.ts';

const read = (query: string) => readCriteria(new URLSearchParams(query));

describe('readCriteria', () => {
	it('reads search and filters from Italian parameter names', () => {
		expect(read('q=porto&genere=Storia&lettera=C&anno=Dal+2020')).toStrictEqual({
			query: 'porto',
			filters: { genre: 'Storia', letter: 'C', period: 'Dal 2020' },
			view: 'shelf'
		});
	});

	it('ignores the old availability parameter of links shared before it was removed', () => {
		expect(read('genere=Cucina&stato=In+prestito')).toStrictEqual({
			query: '',
			filters: { ...noFilters(), genre: 'Cucina' },
			view: 'shelf'
		});
	});

	it('ignores values the menu could never produce instead of failing', () => {
		expect(read('genere=%3Cb%3E&lettera=ZZ&anno=../../etc&stato=<b>').filters).toStrictEqual(noFilters());
		expect(read('lettera=c').filters.letter).toBe('Tutti');
	});

	it('shows the shelf unless the list is asked for by its exact name', () => {
		expect(read('vista=elenco').view).toBe('list');
		expect(read('vista=tabella').view).toBe('shelf');
	});

	it('trims, caps at 80 characters and drops control characters from the search', () => {
		expect(read(`q=${encodeURIComponent('  porto\u0000\u001b[31m  ')}`).query).toBe('porto  [31m');
		expect(read(`q=${'a'.repeat(500)}`).query).toHaveLength(80);
	});

	it('keeps markup as plain text: escaping is the page’s job, not a reason to lose the query', () => {
		expect(read(`q=${encodeURIComponent('<script>alert(1)</script>')}`).query).toBe(
			'<script>alert(1)</script>'
		);
	});
});

describe('writeCriteria', () => {
	it('round-trips through the URL and leaves out defaults', () => {
		const criteria = {
			query: 'Carè',
			filters: { ...noFilters(), letter: 'C', period: '1990–1999' },
			view: 'list'
		} as const;
		const params = writeCriteria(criteria);
		expect(params.toString()).toBe('q=Car%C3%A8&lettera=C&anno=1990%E2%80%931999&vista=elenco');
		expect(readCriteria(params)).toStrictEqual(criteria);
		expect(writeCriteria({ query: '', filters: noFilters(), view: 'shelf' }).toString()).toBe('');
	});
});

describe('hasCriteria', () => {
	it('is false only for the opening shelf', () => {
		expect(hasCriteria({ query: '', filters: noFilters() })).toBe(false);
		expect(hasCriteria({ query: 'a', filters: noFilters() })).toBe(true);
		expect(hasCriteria({ query: '', filters: { ...noFilters(), genre: 'Cucina' } })).toBe(true);
	});
});
