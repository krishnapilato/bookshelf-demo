import { describe, expect, it } from 'vitest';
import type { BookPose } from './engine.ts';
import { lean, leanGoal, slidAway, Sway, tipped } from './shelf-physics.ts';

const pose: BookPose = { x: 100, y: 200, z: 0, thickness: 40, height: 390, tilt: 0, roll: 0, yaw: 0 };

/** Dove sta un angolo del libro, in pixel: `across` e `up` da -1 a 1. */
function corner({ x, y, thickness, height, roll }: BookPose, across: number, up: number): [number, number] {
	const [dx, dy] = [(across * thickness) / 2, (up * height) / 2];
	return [x + dx * Math.cos(roll) - dy * Math.sin(roll), y - (dx * Math.sin(roll) + dy * Math.cos(roll))];
}

describe('leaning', () => {
	it('keeps the foot on the shelf, whichever way it falls', () => {
		for (const [angle, side] of [
			[-0.08, 1],
			[0.08, -1]
		] as const) {
			const [x, y] = corner(tipped(pose, angle), side, -1);
			const [x0, y0] = corner(pose, side, -1);
			expect(x).toBeCloseTo(x0);
			expect(y).toBeCloseTo(y0);
		}
	});

	it('never falls beyond the gap, nor through the books behind', () => {
		const gap = 46;
		const goals = [-1, -2, -3, -4].map((places) => leanGoal(places, gap, pose.height));
		expect(Math.abs(Math.sin(goals[0] ?? 0)) * pose.height).toBeLessThan(gap);
		for (const [i, goal] of goals.slice(1).entries())
			expect(Math.abs(goal)).toBeLessThan(Math.abs(goals[i] ?? 0));
		expect(leanGoal(1, gap, pose.height)).toBe(0);
	});

	it('comes to rest, and upright again when its neighbour returns', () => {
		const wobble = { angle: 0, speed: 0 };
		let frames = 0;
		while (lean(wobble, -0.08, false, 0.016)) expect(frames++).toBeLessThan(300);
		expect(wobble.angle).toBe(-0.08);
		frames = 0;
		while (lean(wobble, 0, true, 0.016)) expect(frames++).toBeLessThan(150);
		expect(wobble.angle).toBe(0);
	});
});

describe('scrolling', () => {
	it('leaves the books behind at first, then they come to rest', () => {
		const sway = new Sway();
		let position = 0;
		sway.step(position, 0.016);
		let most = 0;
		for (let i = 0; i < 20; i++) {
			position += 30;
			sway.step(position, 0.016);
			most = Math.min(most, sway.angle);
		}
		expect(most).toBeLessThan(-0.005);
		expect(most).toBeGreaterThan(-0.06);
		let frames = 0;
		while (sway.step(position, 0.016)) expect(frames++).toBeLessThan(400);
		expect(sway.angle).toBe(0);
	});
});

describe('slidAway', () => {
	it('goes out by the nearest side, behind the others', () => {
		expect(slidAway(pose, 1000, 0)).toStrictEqual(pose);
		const half = slidAway(pose, 1000, 400);
		expect(half?.x).toBeLessThan(pose.x);
		expect(half?.z).toBeLessThan(0);
		expect(slidAway({ ...pose, x: 900 }, 1000, 400)?.x).toBeGreaterThan(900);
		expect(slidAway(pose, 1000, 5000)).toBeNull();
	});
});
