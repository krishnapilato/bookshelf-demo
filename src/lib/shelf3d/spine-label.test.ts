import { describe, expect, it } from 'vitest';
import { fitText, wrapText } from './spine-label.ts';

const oneUnitPerChar = (text: string) => text.length;

describe('fitText', () => {
	it('keeps text that fits and cuts the rest with an ellipsis inside the width', () => {
		expect(fitText('The bus', 7, oneUnitPerChar)).toBe('The bus');
		const cut = fitText('The bus at six', 10, oneUnitPerChar);
		expect(cut).toBe('The bus a…');
		expect(cut.length).toBeLessThanOrEqual(10);
	});

	it('does not leave a space before the ellipsis', () => {
		expect(fitText('The bus at six', 9, oneUnitPerChar)).toBe('The bus…');
	});
});

describe('wrapText', () => {
	it('breaks between words and never exceeds the width', () => {
		const lines = wrapText('A short history of the band', 16, 2, oneUnitPerChar);
		expect(lines).toStrictEqual(['A short history', 'of the band']);
		for (const line of lines) expect(line.length).toBeLessThanOrEqual(16);
	});

	it('puts what does not fit into the ellipsis of the last allowed line', () => {
		expect(wrapText('Tales of the village and its fountains', 12, 2, oneUnitPerChar)).toStrictEqual([
			'Tales of the',
			'village and…'
		]);
	});

	it('cuts a single word longer than the spine', () => {
		expect(wrapText('Incomprehensibilities', 10, 1, oneUnitPerChar)).toStrictEqual(['Incompreh…']);
	});
});
