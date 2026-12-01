import { describe, expect, it } from 'vitest';
import type { BookPose } from './engine.ts';
import { drop, fall, glide, moved, rise } from './shuffle.ts';

const pose: BookPose = { x: 500, y: 300, z: 0, thickness: 44, height: 390, tilt: 0, roll: 0, yaw: 0 };

const at = (x: number) => ({ ...pose, x });

describe('a book that leaves', () => {
	it('starts still, and ends whole above the shelf', () => {
		const move = rise(0, 0, 10, 0.1);
		expect(moved(move, pose, 0).pose.y).toBe(pose.y);
		const end = moved(move, pose, 5000);
		expect(end.done).toBe(true);
		expect(end.pose.y + pose.height / 2).toBeLessThan(0);
	});
});

describe('a book that stays', () => {
	it('goes from its old place to the new one, and ends exactly there', () => {
		const move = glide(0, 0, at(100), pose.x, false);
		expect(moved(move, pose, 0).pose.x).toBeCloseTo(100);
		expect(moved(move, pose, 5000)).toMatchObject({
			done: true,
			pose: { x: 500, y: 300, z: 0, roll: 0, tilt: 0 }
		});
	});

	it('starts exactly where it was, even in mid-air', () => {
		const from = { x: 80, y: 210, z: 60, tilt: 0.2, roll: 0.1 };
		for (const move of [glide(0, 0, from, pose.x, false), fall(0, from)])
			expect(moved(move, { ...pose, tilt: 0 }, 0).pose).toMatchObject(from);
	});

	it('passes in front of those that move less', () => {
		const far = glide(0, 0, at(-300), pose.x, false);
		const near = glide(0, 0, at(480), pose.x, false);
		expect(moved(far, pose, far.ms / 2).pose.z).toBeGreaterThan(moved(near, pose, near.ms / 2).pose.z + 80);
	});
});

describe('a book that arrives', () => {
	it('falls from above, hits once, never sinks, and comes to rest', () => {
		const move = drop(0, 0, 1, true);
		expect(moved(move, pose, 0).pose.y + pose.height / 2).toBeLessThan(0);
		let hits = 0;
		for (let now = 0; now < 2000; now += 16) {
			const { pose: at, hit } = moved(move, pose, now);
			if (hit > 0) hits++;
			expect(at.y).toBeLessThanOrEqual(pose.y + 1e-9);
		}
		expect(hits).toBe(1);
		expect(moved(move, pose, 5000)).toMatchObject({ done: true, pose: { y: 300, z: 0, tilt: 0 } });
	});

	it('bounces less when it is thick', () => {
		const highest = (thickness: number): number => {
			const move = drop(0, 0, 1, true);
			let most = 0;
			for (let now = move.start + move.ms * 0.6; now < 2000; now += 8)
				most = Math.max(most, pose.y - moved(move, { ...pose, thickness }, now).pose.y);
			return most;
		};
		expect(highest(70)).toBeLessThan(highest(36));
	});
});

it('however many books there are, they all start within about a second', () => {
	for (const count of [1, 12, 60, 300]) {
		expect(drop(0, count - 1, count, true).start).toBeLessThan(1100);
		expect(rise(0, count - 1, count, 0).start).toBeLessThan(300);
	}
});
