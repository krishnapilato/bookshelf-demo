/** Keeps books on the plank: books scrolling past the edge thin out until gone, and books near it lean less. */
import type { BookPose } from './engine.ts';
import { plankSide } from './measures.ts';

const GONE = 0.3;
const ROOM = 240;

/** The pose clipped to the plank, or `null` once the book has left it. */
export function onPlank(pose: BookPose, view: number): BookPose | null {
	const side = plankSide(view);
	const [left, right] = [pose.x - pose.thickness / 2, pose.x + pose.thickness / 2];
	const shown = Math.min(right, view - side) - Math.max(left, side);
	if (shown >= pose.thickness) return pose;
	const part = (shown / pose.thickness - GONE) / (1 - GONE);
	if (part <= 0.03) return null;
	const thickness = pose.thickness * part;
	// Stay flush with the neighbour on the plank side.
	return { ...pose, thickness, x: left < side ? right - thickness / 2 : left + thickness / 2 };
}

/** Reduces a lean towards a plank edge as the book gets close to it. */
export function leanWithin({ x, thickness }: BookPose, view: number, angle: number): number {
	const side = plankSide(view);
	const room = Math.max(0, angle > 0 ? x - thickness / 2 - side : view - side - x - thickness / 2);
	return (angle * room) / (room + ROOM);
}
