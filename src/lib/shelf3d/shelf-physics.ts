/** Standing-book physics: leaning into a neighbour's gap and swaying while scrolling. Positive angles lean left. */
import type { BookPose } from './engine.ts';

/** Damped spring chasing an angle. */
export interface Wobble {
	angle: number;
	speed: number;
}

/** Share of the gap the nearest book takes, and how much the ones behind follow. */
const LEAN_SHARE = 0.5;
const FOLLOWERS = [1, 0.4, 0.15];
/** Leaning overshoots a little; uprighting does not, since the book is coming back. */
const LEAN_PULL = 62;
const LEAN_DAMPING = 0.36;
const UPRIGHT_PULL = 24;
const UPRIGHT_DAMPING = 1;

/** Scroll sway: books trail when the shelf starts and overshoot when it stops. Speed (px/s) for near-full sway, and its max. */
const SWAY_PACE = 3400;
const MAX_SWAY = 0.17;
const SWAY_PULL = 70;
const SWAY_DAMPING = 0.26;
/** Smoothing for the jerky scroll speed. */
const SMOOTHING = 14;

const STILL = 0.0006;

/** True while moving. */
function settle(wobble: Wobble, goal: number, pull: number, damping: number, seconds: number): boolean {
	const steps = Math.max(1, Math.ceil(seconds / (1 / 120)));
	const dt = seconds / steps;
	for (let i = 0; i < steps; i++) {
		const force = (goal - wobble.angle) * pull - wobble.speed * 2 * Math.sqrt(pull) * damping;
		wobble.speed += force * dt;
		wobble.angle += wobble.speed * dt;
	}
	if (Math.abs(goal - wobble.angle) > STILL || Math.abs(wobble.speed) > STILL * 8) return true;
	wobble.angle = goal;
	wobble.speed = 0;
	return false;
}

/**
 * Lean target for a book `places` slots from the gap (negative: left of it, leaning right). Only one side leans, the one
 * the removed book dragged; the others stay upright.
 */
export function leanGoal(places: number, gap: number, height: number): number {
	const share = places < 0 ? FOLLOWERS[-places - 1] : undefined;
	return share === undefined ? 0 : -(LEAN_SHARE * gap * share) / height;
}

/** `uprighting`: straightening because the neighbour is returning. */
export function lean(wobble: Wobble, goal: number, uprighting: boolean, seconds: number): boolean {
	return uprighting
		? settle(wobble, goal, UPRIGHT_PULL, UPRIGHT_DAMPING, seconds)
		: settle(wobble, goal, LEAN_PULL, LEAN_DAMPING, seconds);
}

export class Sway {
	private readonly wobble: Wobble = { angle: 0, speed: 0 };
	private last: number | null = null;
	private pace = 0;

	/** Smoothed px/s. */
	get speed(): number {
		return this.pace;
	}

	get angle(): number {
		return this.wobble.angle;
	}

	/** `position`: scroll offset in px. True while swaying. */
	step(position: number, seconds: number): boolean {
		const pace = this.last === null || seconds <= 0 ? 0 : (position - this.last) / seconds;
		this.last = position;
		if (seconds <= 0) return true;
		this.pace += (pace - this.pace) * (1 - Math.exp(-seconds * SMOOTHING));
		if (pace === 0 && Math.abs(this.pace) < 1) this.pace = 0;
		const goal = this.pace === 0 ? 0 : -MAX_SWAY * Math.tanh(this.pace / SWAY_PACE);
		const moving = settle(this.wobble, goal, SWAY_PULL, SWAY_DAMPING, seconds);
		return moving || this.pace !== 0;
	}
}

/** Pivots on the bottom edge it leans towards, keeping the foot on the plank. */
export function tipped(pose: BookPose, angle: number): BookPose {
	if (angle === 0) return pose;
	const side = angle < 0 ? 1 : -1;
	const [x, y] = [(-side * pose.thickness) / 2, pose.height / 2];
	const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
	return {
		...pose,
		x: pose.x + x * cos - y * sin - x,
		y: pose.y - (x * sin + y * cos - y),
		roll: pose.roll + angle
	};
}
