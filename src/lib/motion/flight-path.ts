/** Pure path maths for a book flying between two poses. */
import type { Motion } from '#lib/shelf3d/motion.ts';
import type { BookPose } from '#lib/shelf3d/engine.ts';

/** Slower than physical time so the motion can be followed. */
const PACE = 1.35;

export interface Path {
	from: BookPose;
	to: BookPose;
	motion: Motion;
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
export const easeInOut = (t: number): number => -(Math.cos(Math.PI * clamp(t, 0, 1)) - 1) / 2;

export const durationOf = ({ motion }: Path): number => motion.duration * PACE;
export const contactOf = ({ motion }: Path): number => motion.contact * PACE;

/** Pose after `ms`, with `scale` pixels per metre: an arc whose size interpolates geometrically. */
export function poseAt({ from, to, motion }: Path, ms: number, scale: number): BookPose {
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
