import { describe, expect, it } from 'vitest';
import { Strand, STRAND_POINTS } from './strand.ts';

const HEIGHT = 500;
const LENGTH = 80;
const still = { x: 0, y: 0, z: 0 };
const last = (strand: Strand) => strand.points[STRAND_POINTS - 1] ?? still;

/** Moves from x=0 to x=300 over 0.4 s, then stops. */
function moved(strand: Strand, ms: number) {
	return strand.step({ x: Math.min(300, (ms / 400) * 300), y: 0, z: 0 }, LENGTH, HEIGHT, 1000 / 60);
}

describe('the ribbon', () => {
	it('hangs straight and still under a still book', () => {
		const strand = new Strand();
		let swinging = true;
		for (let i = 0; i < 120; i++) swinging = strand.step(still, LENGTH, HEIGHT, 1000 / 60);
		expect(swinging).toBe(false);
		expect(last(strand).x).toBeCloseTo(0);
		expect(last(strand).y).toBeLessThan(-LENGTH * 0.97);
	});

	it('trails behind, swings past, then comes to rest, without ever stretching much', () => {
		const strand = new Strand();
		moved(strand, 0);
		let trailed = 0;
		let past = 0;
		let frames = 0;
		for (let ms = 16; frames < 600; ms += 16, frames++) {
			const swinging = moved(strand, ms);
			const offset = last(strand).x - Math.min(300, (ms / 400) * 300);
			if (ms < 400) trailed = Math.min(trailed, offset);
			else past = Math.max(past, offset);
			const drop = Math.hypot(offset, last(strand).y);
			expect(drop).toBeLessThan(LENGTH * 1.12);
			if (!swinging) break;
		}
		expect(trailed).toBeLessThan(-8);
		expect(past).toBeGreaterThan(8);
		expect(frames).toBeLessThan(400);
	});
});
