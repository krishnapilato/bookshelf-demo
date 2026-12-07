import { describe, expect, it } from 'vitest';
import { COVER_OPEN, createReading, sheetShape, wedgeLight, type Reading } from './reading.ts';

/** Steps until at rest, checking at every step that nothing intersects. */
function settle(reading: Reading): number {
	for (let ms = 0; ms < 8000; ms += 16) {
		const going = reading.step(16);
		let above = reading.cover.angle;
		for (const leaf of reading.leaves) {
			expect(leaf.angle).toBeLessThanOrEqual(above + 1e-9);
			expect(leaf.angle).toBeGreaterThanOrEqual(0);
			above = leaf.angle;
		}
		if (!going) return ms;
	}
	throw new Error('never comes to rest');
}

describe('reading', () => {
	it('opens on the page asked for, and comes to rest', () => {
		const reading = createReading(4);
		reading.openAt(2);
		expect(settle(reading)).toBeLessThan(5000);
		expect(reading.cover.angle).toBeCloseTo(COVER_OPEN);
		expect(reading.leaves.map(({ angle }) => angle > 2)).toStrictEqual([true, true, false, false]);
	});

	it('closes flat again, pages first', () => {
		const reading = createReading(4);
		reading.openAt(3);
		settle(reading);
		reading.shut();
		settle(reading);
		expect(reading.cover.angle).toBe(0);
		expect(reading.leaves.every(({ angle }) => angle === 0)).toBe(true);
	});

	it('riffles when pages go together, not when they turn one by one', () => {
		const reading = createReading(4);
		const heard = (): number => {
			let total = 0;
			for (let i = 0; i < 400; i++) {
				reading.step(16);
				total += reading.riffled;
			}
			return total;
		};
		reading.openAt(3);
		expect(heard()).toBeGreaterThan(1);
		reading.turn(1);
		expect(heard()).toBe(0);
	});

	it('turns page by page and stops at both ends', () => {
		const reading = createReading(2);
		reading.openAt(0);
		expect([reading.turn(1), reading.turn(1), reading.turn(1)]).toStrictEqual([true, true, false]);
		expect([reading.turn(-1), reading.turn(-1), reading.turn(-1)]).toStrictEqual([true, true, false]);
	});

	it('follows the finger, and a page let go past the middle goes on by itself', () => {
		const reading = createReading(2);
		reading.openAt(0);
		settle(reading);
		reading.hold(0);
		reading.pull(2);
		for (let i = 0; i < 60; i++) reading.step(16);
		expect(reading.leaves[0]?.angle).toBeCloseTo(2, 1);
		reading.letGo();
		settle(reading);
		expect(reading.turned).toBe(1);
		reading.hold(0);
		reading.pull(0.4);
		for (let i = 0; i < 60; i++) reading.step(16);
		reading.letGo();
		settle(reading);
		expect(reading.turned).toBe(0);
	});

	it('barely lifting the cover lets it fall shut', () => {
		const reading = createReading(2);
		reading.hold('cover');
		reading.pull(0.5);
		for (let i = 0; i < 40; i++) reading.step(16);
		reading.letGo();
		settle(reading);
		expect(reading.open).toBe(false);
		expect(reading.cover.angle).toBe(0);
	});
});

describe('wedgeLight', () => {
	it('is darker in a narrow wedge, and near the seam', () => {
		expect(wedgeLight(0.3, 0.2)).toBeLessThan(wedgeLight(2, 0.2));
		expect(wedgeLight(0.3, 0)).toBeLessThan(wedgeLight(0.3, 1));
		expect(wedgeLight(3, 1)).toBeCloseTo(1);
		expect(wedgeLight(0, 0)).toBeGreaterThan(0.3);
	});
});

describe('sheetShape', () => {
	it('never stretches the paper', () => {
		for (const bend of [-0.8, 0, 0.8]) {
			const points = sheetShape({ angle: 1.3, speed: 0, bend, curl: 0 }, 0.6, 24);
			const length = points
				.slice(1)
				.reduce(
					(sum, { out, back }, i) =>
						sum + Math.hypot(out - (points[i]?.out ?? 0), back - (points[i]?.back ?? 0)),
					0
				);
			expect(length).toBeCloseTo(0.6);
		}
	});

	it('never pierces the cover above it, however it bends', () => {
		for (const cover of [0.02, 0.24, 0.8, 2]) {
			const points = sheetShape({ angle: cover * 0.9, speed: 0, bend: 0.85, curl: 0 }, 1, 24, cover);
			for (const { out, back } of points.slice(1)) {
				expect(Math.atan2(out, back)).toBeLessThanOrEqual(cover + 1e-9);
			}
		}
	});

	it('lies on the right when closed and on the left when turned', () => {
		expect(sheetShape({ angle: 0, speed: 0, bend: 0, curl: 0 }, 1, 24).at(-1)?.back).toBeGreaterThan(0.95);
		expect(sheetShape({ angle: Math.PI, speed: 0, bend: 0, curl: 0 }, 1, 24).at(-1)?.back).toBeLessThan(
			-0.95
		);
	});
});
