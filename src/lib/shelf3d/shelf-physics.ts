/**
 * Come si muovono i libri in piedi: si appoggiano nel vuoto lasciato da un vicino, e ondeggiano quando lo scaffale
 * scorre. Solo conti, provati in shelf-physics.test.ts. Un angolo positivo pende a sinistra.
 */
import type { BookPose } from './engine.ts';

/** Una molla smorzata che insegue un angolo. */
export interface Wobble {
	angle: number;
	speed: number;
}

/** Quanto del vuoto si prende chi si appoggia, e quanto lo seguono quelli dietro. */
const LEAN_SHARE = 0.5;
const FOLLOWERS = [1, 0.4, 0.15];
/** Appoggiandosi rimbalza un poco; rimettendosi dritto no, perché il libro sta arrivando. */
const LEAN_PULL = 62;
const LEAN_DAMPING = 0.36;
const UPRIGHT_PULL = 24;
const UPRIGHT_DAMPING = 1;

/** L'ondeggiare dello scorrimento: quanto conta l'accelerazione (rad per px/s²), la molla, il massimo. */
const SWAY_PER_PUSH = 5.2e-5;
const SWAY_PULL = 85;
const SWAY_DAMPING = 0.3;
const MAX_SWAY = 0.055;
/** La velocità dello scorrimento è a scatti: si guarda la sua media. */
const SMOOTHING = 11;

const STILL = 0.0006;

/** Un passo della molla; vero finché si muove. */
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
 * L'angolo verso cui si appoggia un libro a `places` posti dal vuoto: quelli a sinistra (negativi) cadono verso destra.
 * Si appoggia una parte sola, quella da cui il libro è uscito tirandoli: gli altri restano dritti.
 */
export function leanGoal(places: number, gap: number, height: number): number {
	const share = places < 0 ? FOLLOWERS[-places - 1] : undefined;
	return share === undefined ? 0 : -(LEAN_SHARE * gap * share) / height;
}

/** Un passo dell'appoggio: `uprighting` se si rimette dritto perché il vicino torna. */
export function lean(wobble: Wobble, goal: number, uprighting: boolean, seconds: number): boolean {
	return uprighting
		? settle(wobble, goal, UPRIGHT_PULL, UPRIGHT_DAMPING, seconds)
		: settle(wobble, goal, LEAN_PULL, LEAN_DAMPING, seconds);
}

/** Lo scaffale che scorre: i libri restano indietro quando parte, vanno avanti quando si ferma. */
export class Sway {
	private readonly wobble: Wobble = { angle: 0, speed: 0 };
	private last: number | null = null;
	private pace = 0;

	get angle(): number {
		return this.wobble.angle;
	}

	/** `position` è lo scorrimento in pixel. Vero finché i libri ondeggiano. */
	step(position: number, seconds: number): boolean {
		const pace = this.last === null || seconds <= 0 ? 0 : (position - this.last) / seconds;
		this.last = position;
		if (seconds <= 0) return true;
		const before = this.pace;
		this.pace += (pace - this.pace) * (1 - Math.exp(-seconds * SMOOTHING));
		const push = (this.pace - before) / seconds;
		this.wobble.speed -= push * SWAY_PER_PUSH * seconds * SWAY_PULL;
		const moving = settle(this.wobble, 0, SWAY_PULL, SWAY_DAMPING, seconds);
		if (Math.abs(this.wobble.angle) > MAX_SWAY) {
			this.wobble.angle = Math.sign(this.wobble.angle) * MAX_SWAY;
			this.wobble.speed = 0;
		}
		return moving || Math.abs(this.pace) > 1;
	}
}

/** Il libro pende sul suo spigolo in basso, dalla parte verso cui cade: il piede resta sul ripiano. */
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

/** In quanto un libro che non serve più esce di scena, e quanto arretra per passare dietro agli altri. */
const LEAVE_MS = 760;
const LEAVE_BACK = 150;

/** Un libro che lascia lo scaffale: arretra, e scivola via dal lato più vicino. Null quando è uscito. */
export function slidAway(pose: BookPose, width: number, ms: number): BookPose | null {
	const t = ms / LEAVE_MS;
	if (t >= 1) return null;
	if (t <= 0) return pose;
	const back = 1 - (1 - Math.min(1, t * 2.2)) ** 3;
	const away = t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
	const to = pose.x < width / 2 ? -pose.thickness * 3 : width + pose.thickness * 3;
	return { ...pose, x: pose.x + (to - pose.x) * away, z: pose.z - LEAVE_BACK * back };
}
