import { describe, expect, it } from 'vitest';
import { motionFor } from '#lib/shelf3d/motion.ts';
import { contactOf, durationOf, poseAt, type Path } from './flight-path.ts';

const pose = (x: number, y: number, height: number) => ({
	x,
	y,
	z: 0,
	thickness: height / 8,
	height,
	tilt: 0,
	roll: 0,
	yaw: 0
});
const path = (dropped: boolean): Path => ({
	from: pose(100, 400, 390),
	to: pose(300, 120, 60),
	motion: motionFor(0.03, 0.4, dropped)
});

describe('the path of a book', () => {
	it('starts and ends exactly where it must', () => {
		for (const dropped of [true, false]) {
			const way = path(dropped);
			const end = poseAt(way, durationOf(way), 1800);
			expect(end.x).toBeCloseTo(300);
			expect(end.y).toBeCloseTo(120);
			expect(end.height).toBeCloseTo(60);
			expect(end.roll).toBeCloseTo(0);
		}
		expect(poseAt(path(false), 0, 1800)).toMatchObject({ x: 100, y: 400, height: 390 });
	});

	it('comes towards the viewer on the way, and touches down before it is still', () => {
		const way = path(false);
		expect(poseAt(way, durationOf(way) * 0.3, 1800).z).toBeGreaterThan(20);
		expect(contactOf(way)).toBeLessThan(durationOf(way));
	});
});
