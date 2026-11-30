import { describe, expect, it } from 'vitest';
import { createSpin, shortest, THREE_QUARTERS } from './spin.ts';

const LIGHT = 0.35;
const HEAVY = 0.8;

function coastTime(mass: number): number {
	const spin = createSpin(mass);
	for (let i = 0; i < 10; i++) spin.drag(12, 0, 16);
	let ms = 0;
	while (spin.coast(16) && ms < 10_000) ms += 16;
	return ms;
}

describe('turning a book by hand', () => {
	it('follows the hand, all the way round, but never upside down', () => {
		const spin = createSpin(LIGHT);
		for (let i = 0; i < 200; i++) spin.drag(10, 10, 16);
		expect(spin.turn.yaw - THREE_QUARTERS.yaw).toBeGreaterThan(2 * Math.PI);
		expect(spin.turn.pitch).toBeLessThan(1);
	});

	it('goes on by itself when let go, longer if heavy, and always stops', () => {
		expect(coastTime(HEAVY)).toBeGreaterThan(coastTime(LIGHT));
		expect(coastTime(HEAVY)).toBeLessThan(4000);
	});

	it('does not start again when it was held still', () => {
		const spin = createSpin(LIGHT);
		spin.drag(40, 0, 16);
		spin.hold();
		const { yaw } = spin.turn;
		expect(spin.coast(16)).toBe(false);
		expect(spin.turn.yaw).toBe(yaw);
	});

	it('comes back the short way round', () => {
		expect(shortest(2 * Math.PI + 0.2)).toBeCloseTo(0.2);
		expect(shortest(-7)).toBeCloseTo(2 * Math.PI - 7);
		expect(Math.abs(shortest(100))).toBeLessThanOrEqual(Math.PI);
	});
});
