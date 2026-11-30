import { describe, expect, it } from 'vitest';
import { motionFor } from './motion.ts';

const THIN = 0.02;
const THICK = 0.039;

describe('motionFor', () => {
	it('starts at home and ends exactly in place, upright and on the plank', () => {
		for (const dropped of [true, false]) {
			for (const spine of [0.001, THIN, 0.03, THICK, 1]) {
				for (const distance of [0, 0.1, 0.5, 5]) {
					const motion = motionFor(spine, distance, dropped);
					expect(motion.at(0).progress).toBeCloseTo(0, 6);
					expect(motion.at(motion.duration)).toStrictEqual({ progress: 1, swing: 0, drop: 0 });
					expect(motion.at(motion.duration + 500).progress).toBe(1);
					expect(motion.contact).toBeGreaterThan(0);
					expect(motion.contact).toBeLessThanOrEqual(motion.duration);
				}
			}
		}
	});

	it('takes longer for a thicker book, and for a longer way', () => {
		expect(motionFor(THICK, 0.4, false).duration).toBeGreaterThan(motionFor(THIN, 0.4, false).duration);
		expect(motionFor(THIN, 0.8, false).duration).toBeGreaterThan(motionFor(THIN, 0.2, false).duration);
	});

	it('lets the thicker book hit the plank harder, and only if it is dropped', () => {
		expect(motionFor(THICK, 0.4, true).impulse).toBeGreaterThan(motionFor(THIN, 0.4, true).impulse * 1.5);
		expect(motionFor(THICK, 0.4, false).impulse).toBe(0);
		expect(motionFor(THICK, 0.4, true).at(0).drop).toBeGreaterThan(0);
		expect(motionFor(THICK, 0.4, false).at(300).drop).toBe(0);
	});
});
