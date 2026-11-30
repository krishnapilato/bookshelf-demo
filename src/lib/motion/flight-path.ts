/** La strada di un libro tra due posti: solo conti, niente pagina né Three.js. Le prove sono in flight-path.test.ts. */
import type { Motion } from '#lib/shelf3d/motion.ts';
import type { MorphPose } from '#lib/shelf3d/morph.ts';

/** Un terzo più lento del vero: i gesti restano quelli calcolati, ma c'è il tempo di guardarli. */
const PACE = 1.35;

export interface Path {
	from: MorphPose;
	to: MorphPose;
	motion: Motion;
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
export const easeInOut = (t: number): number => -(Math.cos(Math.PI * clamp(t, 0, 1)) - 1) / 2;

export const durationOf = ({ motion }: Path): number => motion.duration * PACE;
export const contactOf = ({ motion }: Path): number => motion.contact * PACE;

/** La posa dopo `ms` millisecondi, con `scale` pixel per metro: la strada è un arco, le misure cambiano in proporzione, il peso fa il resto. */
export function poseAt({ from, to, motion }: Path, ms: number, scale: number): MorphPose {
	const { progress, swing, drop } = motion.at(ms / PACE);
	const way = clamp(progress, 0, 1);
	const dx = to.x - from.x;
	const dy = to.y - from.y;
	const distance = Math.hypot(dx, dy) || 1;
	const bow = Math.sin(Math.PI * way);
	const size = (a: number, b: number) => a * (b / a) ** way;
	return {
		x: mix(from.x, to.x, progress),
		y: mix(from.y, to.y, progress) - bow * Math.min(90, distance * 0.16) - drop * scale,
		z: mix(from.z, to.z, way) + bow * Math.min(180, 40 + distance * 0.2),
		thickness: size(from.thickness, to.thickness),
		height: size(from.height, to.height),
		tilt: from.tilt * (1 - way) + swing * 1.6 * (dy / distance),
		roll: -swing * (dx / distance),
		yaw: bow * 0.42 * (dx / distance)
	};
}
