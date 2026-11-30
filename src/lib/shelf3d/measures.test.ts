import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BOOK_HEIGHT_M, KG_PER_METRE, MODEL_DEPTH, MODEL_THICKNESS } from './measures.ts';

const file = (path: string) => readFileSync(new URL(`../../../${path}`, import.meta.url), 'utf8');

/** Il valore di una costante scritta in un altro linguaggio: `NOME = 0.21` o `const NOME: f64 = 0.21;`. */
function constant(source: string, name: string): number {
	const value = new RegExp(`^(?:const )?${name}(?:: f64)? = ([\\d.]+)`, 'm').exec(source)?.[1];
	if (value === undefined) throw new Error(`Costante non trovata: ${name}`);
	return Number(value);
}

describe('measures', () => {
	it('match the Blender model', () => {
		const blender = file('blender/book.py');
		expect(MODEL_THICKNESS).toBe(constant(blender, 'SPINE_THICKNESS'));
		expect(MODEL_DEPTH).toBe(constant(blender, 'BOOK_DEPTH'));
	});

	it('match the physics in Rust', () => {
		const rust = file('physics/src/lib.rs');
		expect(BOOK_HEIGHT_M).toBe(constant(rust, 'HEIGHT'));
		const mass = constant(rust, 'HEIGHT') * constant(rust, 'DEPTH') * constant(rust, 'DENSITY');
		expect(KG_PER_METRE).toBeCloseTo(mass, 1);
	});
});
