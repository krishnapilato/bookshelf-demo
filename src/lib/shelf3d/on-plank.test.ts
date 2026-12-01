import { describe, expect, it } from 'vitest';
import type { BookPose } from './engine.ts';
import { plankSide } from './measures.ts';
import { leanWithin, onPlank } from './on-plank.ts';

const VIEW = 1200;
const side = plankSide(VIEW);
const pose = (x: number): BookPose => ({
	x,
	y: 200,
	z: 0,
	thickness: 44,
	height: 390,
	tilt: 0,
	roll: 0,
	yaw: 0
});

describe('a book near the edge of the plank', () => {
	it('is untouched when it fits', () => {
		expect(onPlank(pose(600), VIEW)).toStrictEqual(pose(600));
	});

	it('gets thinner and never crosses the edge, on either side, wherever it is', () => {
		for (let x = -60; x < VIEW + 60; x += 1.5) {
			const placed = onPlank(pose(x), VIEW);
			if (!placed) continue;
			expect(placed.x - placed.thickness / 2).toBeGreaterThanOrEqual(side - 1e-9);
			expect(placed.x + placed.thickness / 2).toBeLessThanOrEqual(VIEW - side + 1e-9);
		}
		expect(onPlank(pose(-10), VIEW)).toBeNull();
	});

	it('never leans over the edge, and neighbours never cross', () => {
		for (const angle of [0.2, -0.2]) {
			let last = -Infinity;
			for (let x = side + 22; x < VIEW - side - 22; x += 44) {
				const top = x - Math.sin(leanWithin(pose(x), VIEW, angle)) * 390;
				expect(top - 22).toBeGreaterThanOrEqual(side - 1);
				expect(top + 22).toBeLessThanOrEqual(VIEW - side + 1);
				expect(top).toBeGreaterThan(last);
				last = top;
			}
		}
	});
});
