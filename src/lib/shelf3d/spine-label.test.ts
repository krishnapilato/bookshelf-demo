import { describe, expect, it } from 'vitest';
import { fitText, wrapText } from './spine-label.ts';

const oneUnitPerChar = (text: string) => text.length;

describe('fitText', () => {
	it('keeps text that fits and cuts the rest with an ellipsis inside the width', () => {
		expect(fitText('Il tram', 7, oneUnitPerChar)).toBe('Il tram');
		const cut = fitText('Il tram delle sei', 10, oneUnitPerChar);
		expect(cut).toBe('Il tram d…');
		expect(cut.length).toBeLessThanOrEqual(10);
	});

	it('does not leave a space before the ellipsis', () => {
		expect(fitText('Il tram delle sei', 9, oneUnitPerChar)).toBe('Il tram…');
	});
});

describe('wrapText', () => {
	it('breaks between words and never exceeds the width', () => {
		const lines = wrapText("Breve storia di un'orchestra", 16, 2, oneUnitPerChar);
		expect(lines).toStrictEqual(['Breve storia di', "un'orchestra"]);
		for (const line of lines) expect(line.length).toBeLessThanOrEqual(16);
	});

	it('puts what does not fit into the ellipsis of the last allowed line', () => {
		expect(wrapText('Storia del borgo e delle sue fontane', 12, 2, oneUnitPerChar)).toStrictEqual([
			'Storia del',
			'borgo e del…'
		]);
	});

	it('cuts a single word longer than the spine', () => {
		expect(wrapText('Precipitevolissimevolmente', 10, 1, oneUnitPerChar)).toStrictEqual(['Precipite…']);
	});
});
