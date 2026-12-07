/** Poses of the picked book: on the shelf, pulled out, held closed and held open. */
import { matchingEyeHeight, VIEW_HEIGHT } from './book-model.ts';
import { BOOK_HEIGHT_M, MODEL_DEPTH } from './measures.ts';
import type { Motion } from './motion.ts';
import { shortest, type Turn } from './spin.ts';

/** Centre in viewport pixels, tilt 0–1, angles in radians. */
export interface Pose {
	x: number;
	y: number;
	z: number;
	thickness: number;
	height: number;
	tilt: number;
	yaw: number;
	pitch: number;
	/** Pivot: 0 on the spine (as on the shelf), 1 on the book's centre (as in hand). */
	held: number;
	/** Inertial lag, radians. */
	swing: number;
	eyeHeight: number;
}

export interface Leg {
	from: Pose;
	to: Pose;
	motion: Motion;
}

const EYE_HEIGHT = 0;
/** Open: nearly frontal so both pages read. */
const READING: Turn = { yaw: -1.5, pitch: 0.3 };
/** Spread width relative to height, with margin. */
const SPREAD = 1.5;
/** Slightly under the slot height, since perspective brings it closer. */
const READING_HEIGHT = 0.94;

const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export function standing(rect: DOMRect, tilt: number): Pose {
	const shelfView = document.querySelector('[data-part="layer"]')?.getBoundingClientRect();
	// The shelf and dialog scenes have different vertical origins; match the eye height to avoid a perspective jump.
	const eyeHeight = shelfView
		? matchingEyeHeight(shelfView, { top: 0, height: window.innerHeight })
		: VIEW_HEIGHT;
	return {
		x: rect.left + rect.width / 2,
		y: rect.top + rect.height / 2,
		z: 0,
		thickness: rect.width,
		height: rect.height,
		tilt,
		yaw: 0,
		pitch: 0,
		held: 0,
		swing: 0,
		eyeHeight
	};
}

export function lifted(pose: Pose): Pose {
	return {
		...pose,
		y: pose.y - 40,
		z: pose.z + 160,
		thickness: pose.thickness * 1.08,
		height: pose.height * 1.08
	};
}

/** Open height, capped so the spread fits the viewport. */
function readingHeight(height: number): number {
	return Math.min(height * READING_HEIGHT, (window.innerWidth * 0.97) / SPREAD);
}

/** Held pose. As it opens (`open` 0–1) it turns frontal and shifts so the gutter stays centred, shrinking to fit. */
export function inHand(rect: DOMRect, proportion: number, turn: Turn, open = 0): Pose {
	// Shrink before shifting so the cover never leaves the screen on phones.
	const height = mix(rect.height, readingHeight(rect.height), 1 - (1 - open) ** 2);
	const yaw = mix(open > 0 ? shortest(turn.yaw) : turn.yaw, READING.yaw, open);
	return {
		x: rect.left + rect.width / 2 + (open * MODEL_DEPTH * height) / 2,
		y: rect.top + rect.height / 2,
		z: 0,
		thickness: height * proportion,
		height,
		tilt: 0,
		yaw,
		pitch: mix(turn.pitch, READING.pitch, open),
		held: 1,
		swing: 0,
		eyeHeight: EYE_HEIGHT
	};
}

/** Screen x of the gutter, around which pages turn. */
export function seamX({ x, yaw, height }: Pose): number {
	return x + (Math.sin(yaw) * MODEL_DEPTH * height) / 2;
}

export function poseAt({ from, to, motion }: Leg, ms: number): Pose {
	const { progress, swing, drop } = motion.at(ms);
	const way = Math.min(1, Math.max(0, progress));
	const blend = (key: keyof Pose, t = way) => mix(from[key], to[key], t);
	return {
		x: blend('x', progress),
		y: blend('y', progress) - drop * (to.height / BOOK_HEIGHT_M),
		z: blend('z', progress),
		thickness: blend('thickness'),
		height: blend('height'),
		tilt: blend('tilt'),
		yaw: blend('yaw', progress),
		pitch: blend('pitch'),
		held: blend('held'),
		swing: swing * Math.sign(to.x - from.x || 1),
		eyeHeight: blend('eyeHeight')
	};
}

/** Distance in metres at the book's real-world scale. */
export function metres(a: Pose, b: Pose): number {
	return (Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) / Math.min(a.height, b.height)) * BOOK_HEIGHT_M;
}
