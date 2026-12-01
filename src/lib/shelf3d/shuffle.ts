/**
 * Come lo scaffale cambia libri: chi non serve più viene sfilato verso l'alto, chi resta scorre al suo posto nuovo
 * passando davanti agli altri, chi arriva cade dall'alto e si assesta. Solo conti, provati in shuffle.test.ts.
 */
import type { BookPose } from './engine.ts';

export type Move =
	| { kind: 'rise'; start: number; ms: number; spin: number }
	| { kind: 'glide'; start: number; ms: number; from: From }
	| { kind: 'drop'; start: number; ms: number; from: From | null; landed: boolean };

/** Da dove parte: chi era già in movimento non salta, riprende da lì. */
export type From = Pick<BookPose, 'x' | 'y' | 'z' | 'tilt' | 'roll'>;

/** Dov'è adesso, e cosa è successo in questo istante. */
export interface Moved {
	pose: BookPose;
	/** Ha finito di muoversi. */
	done: boolean;
	/** Ha appena toccato il ripiano: quanto forte, 0–1. Zero altrimenti. */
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
/** Chi resta parte quando i primi si sono già sollevati; chi arriva, quando il posto si è aperto. */
const GLIDE_AFTER_MS = 150;
const DROP_AFTER_MS = 330;
/** Da quanto in alto cade, in altezze di libro: anche la sua ombra, più in basso, comincia fuori vista. */
const ABOVE = 1.15;
/** Quanta parte della caduta è in aria: il resto è il rimbalzo. */
const FALL = 0.56;

const clamp01 = (n: number): number => Math.min(1, Math.max(0, n));
const easeInOut = (t: number): number => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

/** Un libro per volta, ma tutti insieme non durano mai troppo. */
const turn = (index: number, count: number, step: number, most: number): number =>
	index * Math.min(step, most / Math.max(1, count));

/** `weight`: 0 sottile, 1 spesso. */
export function rise(now: number, index: number, count: number, spin: number): Move {
	return { kind: 'rise', start: now + turn(index, count, RISE_STEP_MS, MAX_RISE_MS), ms: RISE_MS, spin };
}

export function glide(now: number, index: number, from: From, toX: number, leaving: boolean): Move {
	const far = Math.min(340, Math.abs(toX - from.x) * 0.28);
	const start = now + (leaving ? GLIDE_AFTER_MS : 0) + index * GLIDE_STEP_MS;
	return { kind: 'glide', start, ms: GLIDE_MS + far, from };
}

/** `first`: lo scaffale era vuoto, nessuno deve fare posto. */
export function drop(now: number, index: number, count: number, first: boolean): Move {
	const start = now + (first ? 60 : DROP_AFTER_MS) + turn(index, count, DROP_STEP_MS, MAX_DROP_MS);
	return { kind: 'drop', start, ms: DROP_MS, from: null, landed: false };
}

/** Era a mezz'aria, e adesso serve di nuovo: cade da lì. */
export function fall(now: number, from: From): Move {
	return { kind: 'drop', start: now, ms: DROP_MS, from, landed: false };
}

function risen(move: Extract<Move, { kind: 'rise' }>, pose: BookPose, t: number): Moved {
	// Prima cede piano, come tirato; poi se ne va.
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
	/** Quanto resta di come stava prima. */
	const rest = (1 - t) ** 3;
	const bow = Math.sin(Math.PI * t);
	const far = Math.min(1, Math.abs(distance) / 420);
	// Si sporge di più chi va più lontano: passa davanti a chi si muove poco.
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
			// Pende all'indietro rispetto al moto, come un libro spinto dal basso.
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
	// Un rimbalzo, e uno che quasi non si vede: sottile di più, spesso appena.
	const rest = (t - FALL) / (1 - FALL);
	const bounce = Math.abs(Math.sin(rest * Math.PI * 2)) * (1 - rest) ** 2.2 * pose.height * 0.028 * light;
	const hit = move.landed ? 0 : 0.45 + 0.55 * (1 - light);
	move.landed = true;
	return { done: t >= 1, hit, pose: { ...pose, y: pose.y - bounce } };
}

/** La posa di adesso, per un libro il cui posto di riposo è `pose`. */
export function moved(move: Move, pose: BookPose, now: number): Moved {
	const t = clamp01((now - move.start) / move.ms);
	if (move.kind === 'rise') return risen(move, pose, t);
	if (move.kind === 'glide') return glided(move, pose, t);
	return dropped(move, pose, t);
}
