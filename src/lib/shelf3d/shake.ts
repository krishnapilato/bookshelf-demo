/**
 * Scuotere il libro chiuso: conta quanto bruscamente la mano cambia velocità, non quanto va veloce. Girarlo piano non
 * smuove niente; a strattoni la copertina resta indietro e si solleva, e il libro segue la mano con il suo peso. Solo
 * conti, provati in shake.test.ts.
 */
import type { Turn } from './spin.ts';

/** Sotto questa accelerazione (rad/s²) la copertina non si accorge di niente; oltre, quanta ne prende. */
const CALM = 45;
const TAKES = 0.21;
/** Dall'altra parte lo strattone la ributta contro le pagine: ci batte. */
const BACK = 0.8;
/** La velocità della mano arriva a scatti: si guarda la sua media. */
const SMOOTHING = 45;
/** Di quanto il libro si sposta e si inclina, per rad/s, e al massimo. */
const DRIFT_PX = 2.7;
const MAX_DRIFT_PX = 62;
const ROLL = 0.011;
const MAX_ROLL = 0.2;
const PULL = 240;
const DAMPING = 0.4;

const clamp = (n: number, limit: number): number => Math.min(limit, Math.max(-limit, n));

/** Una molla che insegue la mano. */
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

	/** Spostamento in pixel, e quanto si inclina. */
	get x(): number {
		return this.across.at;
	}

	get y(): number {
		return this.down.at;
	}

	get roll(): number {
		return this.tilt.at;
	}

	/** Un passo: `turn` è come la mano lo tiene adesso. Restituisce la spinta alla copertina, rad/s: positiva la apre, negativa la ributta. */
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

	/** Vero se il libro si sta ancora muovendo con la mano. */
	get moving(): boolean {
		return ![this.across.still(0.25), this.down.still(0.25), this.tilt.still(0.0008)].every(Boolean);
	}

	/** Ripreso da un'altra parte: il salto non è uno strattone. */
	forget(): void {
		this.last = null;
		this.rate = { yaw: 0, pitch: 0 };
	}
}
