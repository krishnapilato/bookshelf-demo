/** Le pose del libro estratto: sullo scaffale, fuori, in mano chiuso e in mano aperto. Solo conti. */
import { matchingEyeHeight, VIEW_HEIGHT } from './book-model.ts';
import { BOOK_HEIGHT_M, MODEL_DEPTH } from './measures.ts';
import type { Motion } from './motion.ts';
import { shortest, type Turn } from './spin.ts';

/** Una posa: centro in pixel della finestra, misure, piega verso chi guarda (0–1) e giro (radianti). */
export interface Pose {
	x: number;
	y: number;
	z: number;
	thickness: number;
	height: number;
	tilt: number;
	yaw: number;
	pitch: number;
	/** 0 gira sul dorso, come sullo scaffale; 1 gira sul centro del libro, come in mano. */
	held: number;
	/** Quanto resta indietro per il suo peso, in radianti. */
	swing: number;
	eyeHeight: number;
}

/** Un tratto del viaggio: da una posa all'altra, con i tempi della fisica. */
export interface Leg {
	from: Pose;
	to: Pose;
	motion: Motion;
}

/** Nella scheda lo sguardo è all'altezza del centro del libro. */
export const EYE_HEIGHT = 0;
/** Aperto, si guarda quasi di fronte, appena dall'alto: si leggono le due pagine. */
const READING: Turn = { yaw: -1.5, pitch: 0.3 };
/** Due pagine affiancate, rispetto all'altezza del libro; con un po' d'aria attorno. */
const SPREAD = 1.5;
/** Alto quanto il suo posto da aperto: la prospettiva lo avvicina, quindi un poco meno. */
const READING_HEIGHT = 0.94;

const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export function standing(rect: DOMRect, tilt: number): Pose {
	const shelfView = document.querySelector('[data-part="layer"]')?.getBoundingClientRect();
	// Le due scene hanno origini verticali diverse. Pareggiare solo l'altezza locale
	// della camera lascia un salto di prospettiva sui punti fuori dal piano del dorso.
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

/** Fuori dallo scaffale, verso chi guarda: più su, più vicino, ancora piegato. */
export function lifted(pose: Pose): Pose {
	return {
		...pose,
		y: pose.y - 40,
		z: pose.z + 160,
		thickness: pose.thickness * 1.08,
		height: pose.height * 1.08
	};
}

/** Quanto è alto il libro aperto nel suo posto: due pagine devono stare nella finestra. */
function readingHeight(height: number): number {
	return Math.min(height * READING_HEIGHT, (window.innerWidth * 0.97) / SPREAD);
}

/**
 * In mano a chi guarda, girato come lo si vuole. Aprendolo (`open` da 0 a 1) si mette di fronte e si sposta, così la
 * piega tra le due pagine resta al centro; e si stringe, se due pagine non ci stanno.
 */
export function inHand(rect: DOMRect, proportion: number, turn: Turn, open = 0): Pose {
	// Si stringe prima di spostarsi: su un telefono la copertina non esce di lato.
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

/** Dove sta la cucitura sullo schermo: le pagine girano attorno a lei. */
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
		// Girando, il peso porta il libro un poco oltre e poi indietro.
		yaw: blend('yaw', progress),
		pitch: blend('pitch'),
		held: blend('held'),
		swing: swing * Math.sign(to.x - from.x || 1),
		eyeHeight: blend('eyeHeight')
	};
}

/** Metri tra due pose, alla grandezza del libro sullo scaffale. */
export function metres(a: Pose, b: Pose): number {
	return (Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) / Math.min(a.height, b.height)) * BOOK_HEIGHT_M;
}
