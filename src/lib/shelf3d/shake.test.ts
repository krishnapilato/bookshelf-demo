import { describe, expect, it } from 'vitest';
import { createReading } from './reading.ts';
import { Shake } from './shake.ts';

/** Scuote avanti e indietro: ampiezza in radianti, volte al secondo. Quanto si apre la copertina, e quanto si sposta. */
function shaken(amplitude: number, hertz: number): { cover: number; drift: number; claps: number } {
	const shake = new Shake();
	const reading = createReading(5);
	let [cover, drift, claps] = [0, 0, 0];
	for (let i = 0; i < 150; i++) {
		const yaw = amplitude * Math.sin(2 * Math.PI * hertz * (i / 60));
		reading.jolt(shake.step({ yaw, pitch: 0 }, 1000 / 60));
		reading.step(1000 / 60);
		cover = Math.max(cover, reading.cover.angle);
		drift = Math.max(drift, Math.abs(shake.x));
		if (reading.clapped > 0.5) claps++;
	}
	return { cover, drift, claps };
}

describe('shaking a closed book', () => {
	it('does nothing to the cover when turned gently, however far', () => {
		expect(shaken(1.5, 0.4).cover).toBeLessThan(0.01);
	});

	it('lifts the cover the more the harder it is shaken, and it claps back', () => {
		const [soft, hard, wild] = [shaken(0.4, 3), shaken(0.7, 4), shaken(1, 5)];
		expect(soft.cover).toBeGreaterThan(0.02);
		expect(hard.cover).toBeGreaterThan(soft.cover * 1.3);
		expect(wild.cover).toBeGreaterThanOrEqual(hard.cover);
		expect(wild.cover).toBeLessThan(0.65);
		expect(wild.claps).toBeGreaterThan(2);
		expect(hard.drift).toBeGreaterThan(soft.drift);
	});

	it('comes to rest in place when the hand stops', () => {
		const shake = new Shake();
		for (let i = 0; i < 30; i++) shake.step({ yaw: Math.sin(i), pitch: 0 }, 16);
		let frames = 0;
		do {
			shake.step({ yaw: 0.4, pitch: 0 }, 16);
			expect(frames++).toBeLessThan(200);
		} while (shake.moving);
		expect(shake.x).toBe(0);
	});
});
