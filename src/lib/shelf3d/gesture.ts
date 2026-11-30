/**
 * I gesti dell'apertura, nei tempi che piacciono a chi guarda: la forma è disegnata (parte e arriva piano), la durata e
 * l'oscillazione vengono dal peso. Rimettere a posto, invece, è tutta fisica (motion.ts).
 */
import { KG_PER_METRE } from './measures.ts';
import { motionFor, type Motion } from './motion.ts';

type Ease = (t: number) => number;
export const easeInOutSine: Ease = (t) => -(Math.cos(Math.PI * t) - 1) / 2;
export const easeInOutCubic: Ease = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

/** Un libro medio, kg: i tempi qui sotto sono i suoi. */
const TYPICAL = 0.55;

/** Più pesa, più ci mette: poco, perché il gesto resti lo stesso. */
function paceOf(thickness: number): number {
	return ((thickness * KG_PER_METRE) / TYPICAL) ** 0.22;
}

/** `distance` in metri: quanto il libro resta indietro e poi va oltre, girando. Zero se si sposta appena. */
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
