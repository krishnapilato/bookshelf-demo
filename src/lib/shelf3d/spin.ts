/** Drag-to-rotate with inertia; heavier books coast longer. */

/** Radians. `yaw` turns around the spine, `pitch` tips the head of the book. */
export interface Turn {
	yaw: number;
	pitch: number;
}

/** Three-quarter view: spine left, cover front, a little of the top edge. */
export const THREE_QUARTERS: Turn = { yaw: -0.72, pitch: 0.3 };
const MAX_PITCH = 0.85;
/** Radianti per pixel trascinato. */
const SENSITIVITY = 0.0085;
/** Time constant for a 0.5 kg book. */
const COASTING_S = 0.42;
/** rad/s. */
const STILL = 0.04;
const MAX_SPEED = 9;

const clamp = (n: number, limit: number) => Math.min(limit, Math.max(-limit, n));

export interface Spin {
	readonly turn: Turn;
	drag: (dx: number, dy: number, ms: number) => void;
	/** Zeroes velocity so a still release does not coast. */
	hold: () => void;
	/** One inertia step; false once stopped. */
	coast: (ms: number) => boolean;
	reset: () => void;
}

/** Equivalent angle closest to zero, so returns take the short way round. */
export function shortest(angle: number): number {
	const full = 2 * Math.PI;
	return angle - full * Math.round(angle / full);
}

export function createSpin(mass: number): Spin {
	let turn: Turn = { ...THREE_QUARTERS };
	let speed: Turn = { yaw: 0, pitch: 0 };
	const coasting = COASTING_S * Math.sqrt(mass / 0.5);
	return {
		get turn() {
			return turn;
		},
		drag(dx, dy, ms) {
			const yaw = dx * SENSITIVITY;
			const pitch = dy * SENSITIVITY;
			turn = { yaw: turn.yaw + yaw, pitch: clamp(turn.pitch + pitch, MAX_PITCH) };
			// Smoothed so a last-instant jitter does not dominate.
			const seconds = Math.max(ms, 8) / 1000;
			speed = {
				yaw: clamp(speed.yaw * 0.6 + (yaw / seconds) * 0.4, MAX_SPEED),
				pitch: clamp(speed.pitch * 0.6 + (pitch / seconds) * 0.4, MAX_SPEED)
			};
		},
		hold() {
			speed = { yaw: 0, pitch: 0 };
		},
		coast(ms) {
			const seconds = Math.min(ms, 50) / 1000;
			turn = {
				yaw: turn.yaw + speed.yaw * seconds,
				pitch: clamp(turn.pitch + speed.pitch * seconds, MAX_PITCH)
			};
			const left = Math.exp(-seconds / coasting);
			speed = { yaw: speed.yaw * left, pitch: speed.pitch * left };
			return Math.hypot(speed.yaw, speed.pitch) > STILL;
		},
		reset() {
			turn = { ...THREE_QUARTERS };
			speed = { yaw: 0, pitch: 0 };
		}
	};
}
