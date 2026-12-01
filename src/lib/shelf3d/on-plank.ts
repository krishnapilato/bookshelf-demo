/**
 * I libri stanno sulla tavola e non la superano mai: chi scorre oltre il bordo si assottiglia fino a sparire, sempre
 * intero, e chi è vicino al bordo non si piega fuori. Solo conti, provati in on-plank.test.ts.
 */
import type { BookPose } from './engine.ts';
import { plankSide } from './measures.ts';

/** Sotto questa parte di libro rimasta sulla tavola, non c'è più. */
const GONE = 0.3;
/** Quanto spazio di lato serve perché un libro si pieghi quasi del tutto, in pixel. */
const ROOM = 240;

/** Il libro che ci sta, più sottile se sta uscendo; `null` se è uscito. */
export function onPlank(pose: BookPose, view: number): BookPose | null {
	const side = plankSide(view);
	const [left, right] = [pose.x - pose.thickness / 2, pose.x + pose.thickness / 2];
	const shown = Math.min(right, view - side) - Math.max(left, side);
	if (shown >= pose.thickness) return pose;
	const part = (shown / pose.thickness - GONE) / (1 - GONE);
	if (part <= 0.03) return null;
	const thickness = pose.thickness * part;
	// Resta accostato al vicino, dalla parte che sta sulla tavola.
	return { ...pose, thickness, x: left < side ? right - thickness / 2 : left + thickness / 2 };
}

/** L'angolo che un libro si può permettere: vicino al bordo verso cui pende, sempre meno. */
export function leanWithin({ x, thickness }: BookPose, view: number, angle: number): number {
	const side = plankSide(view);
	const room = Math.max(0, angle > 0 ? x - thickness / 2 - side : view - side - x - thickness / 2);
	return (angle * room) / (room + ROOM);
}
