/** 3D shelf rearranging moves: leaving books rise out, staying books glide to their new slot, new books drop in. */
import type { BookPose } from './engine.ts';

export type Move =
	| { kind: 'rise'; start: number; ms: number; spin: number }
	| { kind: 'glide'; start: number; ms: number; from: From }
	| { kind: 'drop'; start: number; ms: number; from: From | null; landed: boolean };

/** Starting pose, so a book already in motion continues without a jump. */
export type From = Pick<BookPose, 'x' | 'y' | 'z' | 'tilt' | 'roll'>;

export interface Moved {
	pose: BookPose;
	done: boolean;
	/** Impact strength 0–1 on the frame it lands, else 0. */
	hit: number;
}

const RISE_MS = 560;
const RISE_STEP_MS = 16;
const MAX_RISE_MS = 260;
const GLIDE_MS = 720;
const GLIDE_STEP_MS = 9;
const DROP_MS = 820;
const DROP_STEP_MS = 40;
const MAX_DROP_MS = 1000;
const GLIDE_AFTER_MS = 150;
const DROP_AFTER_MS = 330;
/** Drop height in book heights, high enough that the shadow also starts off-screen. */
const ABOVE = 1.15;
/** Share of the drop spent falling; the rest is the bounce. */
const FALL = 0.56;

const clamp01 = (n: number): number => Math.min(1, Math.max(0, n));
const easeInOut = (t: number): number => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

/** Stagger capped so the whole group never takes too long. */
const turn = (index: number, count: number, step: number, most: number): number =>
	index * Math.min(step, most / Math.max(1, count));

export function rise(now: number, index: number, count: number, spin: number): Move {
	return { kind: 'rise', start: now + turn(index, count, RISE_STEP_MS, MAX_RISE_MS), ms: RISE_MS, spin };
}

export function glide(now: number, index: number, from: From, toX: number, leaving: boolean): Move {
	const far = Math.min(340, Math.abs(toX - from.x) * 0.28);
	const start = now + (leaving ? GLIDE_AFTER_MS : 0) + index * GLIDE_STEP_MS;
	return { kind: 'glide', start, ms: GLIDE_MS + far, from };
}

/** `first`: the shelf was empty, so no one needs to make room. */
export function drop(now: number, index: number, count: number, first: boolean): Move {
	const start = now + (first ? 60 : DROP_AFTER_MS) + turn(index, count, DROP_STEP_MS, MAX_DROP_MS);
	return { kind: 'drop', start, ms: DROP_MS, from: null, landed: false };
}

/** A book caught mid-air that is needed again falls from where it is. */
export function fall(now: number, from: From): Move {
	return { kind: 'drop', start: now, ms: DROP_MS, from, landed: false };
}

function risen(move: Extract<Move, { kind: 'rise' }>, pose: BookPose, t: number): Moved {
	const up = t ** 2.6;
	const loose = Math.sin(Math.PI * Math.min(1, t * 1.4));
	return {
		done: t >= 1,
		hit: 0,
		pose: {
			...pose,
			y: pose.y - (pose.y + pose.height) * up,
			z: pose.z + 70 * Math.min(1, t * 2.4),
			tilt: Math.max(pose.tilt * (1 - t), 0.45 * loose),
			roll: pose.roll + move.spin * up
		}
	};
}

function glided(move: Extract<Move, { kind: 'glide' }>, pose: BookPose, t: number): Moved {
	if (t >= 1) return { done: true, hit: 0, pose };
	const way = easeInOut(t);
	const { from } = move;
	const distance = pose.x - from.x;
	const rest = (1 - t) ** 3;
	const bow = Math.sin(Math.PI * t);
	const far = Math.min(1, Math.abs(distance) / 420);
	// Books travelling further come further forward, passing in front of the others.
	const speed = bow ** 2;
	return {
		done: false,
		hit: 0,
		pose: {
			...pose,
			x: from.x + distance * way,
			y: pose.y + (from.y - pose.y) * rest - bow * (8 + 34 * far),
			z: pose.z + from.z * rest + bow * (26 + 150 * far),
			tilt: pose.tilt + from.tilt * rest + bow * 0.3 * far,
			roll: pose.roll + from.roll * rest + Math.sign(distance) * speed * 0.16 * far
		}
	};
}

function dropped(move: Extract<Move, { kind: 'drop' }>, pose: BookPose, t: number): Moved {
	const start = move.from ?? { x: pose.x, y: -pose.height * ABOVE, z: 46, tilt: 0.3, roll: 0 };
	const light = clamp01(1.3 - (pose.thickness / pose.height) * 7);
	if (t < FALL) {
		const fallen = (t / FALL) ** 2;
		return {
			done: false,
			hit: 0,
			pose: {
				...pose,
				x: pose.x + (start.x - pose.x) * (1 - fallen),
				y: pose.y + (start.y - pose.y) * (1 - fallen),
				z: pose.z + start.z * (1 - fallen),
				tilt: start.tilt * (1 - fallen),
				roll: pose.roll + start.roll * (1 - fallen)
			}
		};
	}
	// Thin books bounce more than thick ones.
	const rest = (t - FALL) / (1 - FALL);
	const bounce = Math.abs(Math.sin(rest * Math.PI * 2)) * (1 - rest) ** 2.2 * pose.height * 0.028 * light;
	const hit = move.landed ? 0 : 0.45 + 0.55 * (1 - light);
	move.landed = true;
	return { done: t >= 1, hit, pose: { ...pose, y: pose.y - bounce } };
}

/** Current pose for a book whose resting pose is `pose`. */
export function moved(move: Move, pose: BookPose, now: number): Moved {
	const t = clamp01((now - move.start) / move.ms);
	if (move.kind === 'rise') return risen(move, pose, t);
	if (move.kind === 'glide') return glided(move, pose, t);
	return dropped(move, pose, t);
}
