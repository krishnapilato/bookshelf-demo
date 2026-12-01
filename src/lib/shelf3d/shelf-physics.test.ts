import { describe, expect, it } from 'vitest';
import type { BookPose } from './engine.ts';
import { lean, leanGoal, Sway, tipped } from './shelf-physics.ts';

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
	/** Quanto pendono al massimo, scorrendo a tanti pixel al secondo. */
	const most = (pace: number): number => {
		const sway = new Sway();
		let angle = 0;
		for (let i = 0; i < 60; i++) {
			sway.step((i * pace) / 60, 1 / 60);
			angle = Math.max(angle, Math.abs(sway.angle));
		}
		return angle;
	};

	it('leans the more the faster it goes', () => {
		const leans = [200, 600, 1500, 4000].map(most);
		for (const [i, angle] of leans.slice(1).entries()) expect(angle).toBeGreaterThan((leans[i] ?? 0) * 1.4);
		expect(leans[0]).toBeLessThan(0.03);
		expect(most(20_000)).toBeLessThan(0.3);
	});

	it('leaves the books behind, then goes past and comes to rest', () => {
		const sway = new Sway();
		for (let i = 0; i < 40; i++) sway.step(i * 50, 1 / 60);
		expect(sway.angle).toBeLessThan(-0.02);
		let past = 0;
		let frames = 0;
		while (sway.step(39 * 50, 1 / 60)) {
			past = Math.max(past, sway.angle);
			expect(frames++).toBeLessThan(500);
		}
		expect(past).toBeGreaterThan(0.005);
		expect(sway.angle).toBe(0);
	});
});
