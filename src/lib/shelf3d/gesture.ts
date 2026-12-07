/** Authored gesture curves whose duration and sway scale with the book's weight. Putting back is pure physics (motion.ts). */
import { KG_PER_METRE } from './measures.ts';
import { motionFor, type Motion } from './motion.ts';

type Ease = (t: number) => number;
export const easeInOutSine: Ease = (t) => -(Math.cos(Math.PI * t) - 1) / 2;
export const easeInOutCubic: Ease = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

/** Reference mass (kg) for the authored timings. */
const TYPICAL = 0.55;

function paceOf(thickness: number): number {
	return ((thickness * KG_PER_METRE) / TYPICAL) ** 0.22;
}

/** `distance` in metres adds physical swing; 0 for none. */
export function gesture(thickness: number, ms: number, ease: Ease, distance = 0): Motion {
	const duration = ms * paceOf(thickness);
	const weight = distance > 0 ? motionFor(thickness, distance, false) : null;
	return {
		duration,
		contact: duration,
		impulse: 0,
		at(now) {
			const t = Math.min(1, Math.max(0, now / duration));
			return { progress: ease(t), swing: weight?.at(t * weight.duration).swing ?? 0, drop: 0 };
		}
	};
}
