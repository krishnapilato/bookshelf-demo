import { describe, expect, it } from 'vitest';
import { easeInOutCubic, easeInOutSine, gesture } from './gesture.ts';

const THIN = 0.02;
const THICK = 0.039;

describe('the opening gesture', () => {
	it('starts and ends exactly in place, still', () => {
		for (const ease of [easeInOutSine, easeInOutCubic]) {
			const motion = gesture(THIN, 800, ease, 0.4);
			expect(motion.at(0).progress).toBeCloseTo(0);
			expect(motion.at(motion.duration)).toStrictEqual({ progress: 1, swing: 0, drop: 0 });
		}
	});

	it('is a little slower for a thick book, and swings it more', () => {
		const [thin, thick] = [gesture(THIN, 800, easeInOutCubic, 0.4), gesture(THICK, 800, easeInOutCubic, 0.4)];
		expect(thick.duration).toBeGreaterThan(thin.duration);
		expect(thick.duration).toBeLessThan(thin.duration * 1.3);
		const most = (motion: typeof thin) =>
			Math.max(
				...Array.from({ length: 40 }, (_, i) => Math.abs(motion.at((motion.duration * i) / 40).swing))
			);
		expect(most(thick)).toBeGreaterThan(most(thin));
	});
});
