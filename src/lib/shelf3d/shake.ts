/** Shaking the closed book: jerks (not speed) lift the cover, and the book trails the hand on springs. */
import type { Turn } from './spin.ts';

/** Angular acceleration (rad/s²) below which the cover ignores the motion, and the share it takes above. */
const CALM = 45;
const TAKES = 0.21;
/** Opposite jerks slam the cover back against the pages. */
const BACK = 0.8;
const SMOOTHING = 45;
/** Drift and roll per rad/s, and their limits. */
const DRIFT_PX = 2.7;
const MAX_DRIFT_PX = 62;
const ROLL = 0.011;
const MAX_ROLL = 0.2;
const PULL = 240;
const DAMPING = 0.4;

const clamp = (n: number, limit: number): number => Math.min(limit, Math.max(-limit, n));

/** Damped spring towards a moving goal. */
class Follower {
	at = 0;
	private speed = 0;

	step(goal: number, dt: number): void {
		const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
		for (let i = 0; i < steps; i++) {
			this.speed += ((goal - this.at) * PULL - this.speed * 2 * Math.sqrt(PULL) * DAMPING) * (dt / steps);
			this.at += this.speed * (dt / steps);
		}
	}

	still(room: number): boolean {
		if (Math.abs(this.at) > room || Math.abs(this.speed) > room * 8) return false;
		this.at = this.speed = 0;
		return true;
	}
}

export class Shake {
	private readonly across = new Follower();
	private readonly down = new Follower();
	private readonly tilt = new Follower();
	private last: Turn | null = null;
	private rate: Turn = { yaw: 0, pitch: 0 };

	get x(): number {
		return this.across.at;
	}

	get y(): number {
		return this.down.at;
	}

	get roll(): number {
		return this.tilt.at;
	}

	/** Returns the push on the cover in rad/s: positive opens it, negative slams it shut. */
	step(turn: Turn, ms: number): number {
		const dt = Math.min(0.05, ms / 1000);
		const before = this.last ?? turn;
		this.last = turn;
		if (dt <= 0) return 0;
		const keep = 1 - Math.exp(-dt * SMOOTHING);
		const yaw = this.rate.yaw + ((turn.yaw - before.yaw) / dt - this.rate.yaw) * keep;
		const pitch = this.rate.pitch + ((turn.pitch - before.pitch) / dt - this.rate.pitch) * keep;
		const jerk = (yaw - this.rate.yaw) / dt;
		const nod = Math.abs(pitch - this.rate.pitch) / dt;
		this.rate = { yaw, pitch };
		this.across.step(clamp(yaw * DRIFT_PX, MAX_DRIFT_PX), dt);
		this.down.step(clamp(pitch * DRIFT_PX, MAX_DRIFT_PX), dt);
		this.tilt.step(clamp(yaw * ROLL, MAX_ROLL), dt);
		const felt = Math.max(0, Math.abs(jerk) + nod * 0.4 - CALM) * dt * TAKES;
		return jerk >= 0 ? felt : -felt * BACK;
	}

	get moving(): boolean {
		return ![this.across.still(0.25), this.down.still(0.25), this.tilt.still(0.0008)].every(Boolean);
	}

	/** Call after a discontinuity so the jump is not read as a jerk. */
	forget(): void {
		this.last = null;
		this.rate = { yaw: 0, pitch: 0 };
	}
}
