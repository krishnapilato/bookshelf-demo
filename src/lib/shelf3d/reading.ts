/**
 * Il libro che si apre e le pagine che si voltano: solo conti, provati in reading.test.ts.
 * Angoli in radianti attorno al dorso: 0 chiuso (a destra), π del tutto a sinistra.
 */

/** La copertina aperta non arriva a piatto: il cartone resta appena sollevato. */
export const COVER_OPEN = 3.02;
/** Una pagina girata si appoggia sulla copertina, appena sopra. */
const LEAF_GAP = 0.012;
/** La pagina dopo si muove quando quella prima è già passata: si voltano in fila, non a blocco. */
const FOLLOW = 0.8;
/** Quanto in fretta tornano al loro posto (molla smorzata, 1/s²): il cartone pesa, la carta no. */
const COVER_PULL = 15;
const LEAF_PULL = 19;
const DAMPING = 0.95;
/** L'aria piega la pagina in corsa: la parte libera resta indietro, o va avanti se la tira il dito. */
const AIR_BEND = 0.24;
const FINGER_BEND = 0.3;
const MAX_BEND = 0.85;
/** Quanto si solleva, da sola, la copertina o la pagina che si può prendere. */
const COVER_NUDGE = 0.24;
const LEAF_NUDGE = 0.05;
/** In quanto l'angolo si arriccia, e quanto ne resta mentre il dito lo porta. */
const CURL_RATE = 9;
const CURL_HELD = 0.45;
/** Chiudendosi per tornare al suo posto, il libro non si fa aspettare. */
const HURRY = 1.9;
/** Chiudendosi la copertina non frena: arriva sulle pagine con la sua corsa, e ci batte. */
const SHUT_REST = -0.14;
/** Scosso, il libro si socchiude fin qui, e a questa velocità al massimo (rad/s): la mano lo tiene comunque. */
const LOOSE_AT_MOST = 0.6;
const MAX_JOLT = 8;
const LOOSE_PULL = 34;
/** Una pagina in corsa, rad/s, e la metà della sua strada. */
const RACING = 0.9;
const HALF_WAY = Math.PI / 2;
/** Sotto questa velocità, e a questo angolo dal suo posto, è ferma. */
const STILL = 0.004;

export interface Hinge {
	angle: number;
	speed: number;
	/** Quanto è curva, radianti tra il dorso e il bordo libero. */
	bend: number;
	/** Quanto è arricciato l'angolo in basso, 0–1. */
	curl: number;
}

/** Cosa tiene il dito: la copertina, una pagina, niente. */
export type Held = 'cover' | number | null;

export interface Reading {
	readonly cover: Hinge;
	readonly leaves: readonly Hinge[];
	/** Quante pagine sono, o stanno andando, a sinistra. */
	readonly turned: number;
	readonly open: boolean;
	readonly held: Held;
	/** Solleva appena questa parte, per dire che si può prendere; null la lascia ricadere. */
	nudge: Held;
	/** `first`: la prima pagina da mostrare, saltando le guardie. */
	openAt: (first: number) => void;
	/** `hurry`: più in fretta, perché deve tornare. */
	shut: (hurry?: boolean) => void;
	/** Avanti (1) o indietro (-1) di una pagina; falso se non ce ne sono più. */
	turn: (by: 1 | -1) => boolean;
	hold: (what: Held) => void;
	/** Il dito porta ciò che tiene a questo angolo. */
	pull: (angle: number) => void;
	/** Lasciato: va da dove è più vicino, o dove lo portava la mano. */
	letGo: () => void;
	/** Un passo del tempo; falso quando tutto è fermo. */
	step: (ms: number) => boolean;
	/** Quante pagine hanno passato la metà nell'ultimo passo, insieme ad altre in corsa: è una raffica. */
	readonly riffled: number;
	/** Uno strattone al libro chiuso: la copertina resta indietro di tanti rad/s, o (negativa) ci torna. */
	jolt: (push: number) => void;
	/** Quanto forte la copertina ha battuto sulle pagine nell'ultimo passo, rad/s; zero se non ha battuto. */
	readonly clapped: number;
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
const hinge = (): Hinge => ({ angle: 0, speed: 0, bend: 0, curl: 0 });

class Pages implements Reading {
	readonly cover = hinge();
	readonly leaves: Hinge[];
	turned = 0;
	open = false;
	held: Held = null;
	nudge: Held = null;
	riffled = 0;
	clapped = 0;
	/** La copertina si muove per uno strattone, non perché qualcuno apre. */
	private loose = false;
	/** Dove il dito vuole ciò che tiene. */
	private wanted = 0;
	private pace = 1;

	constructor(count: number) {
		this.leaves = Array.from({ length: count }, hinge);
	}

	jolt(push: number): void {
		if (push === 0 || this.open || this.held !== null || (push < 0 && !this.loose)) return;
		this.loose = true;
		this.cover.speed = clamp(this.cover.speed + push, -MAX_JOLT, MAX_JOLT);
		// Le prime pagine la seguono, ognuna un poco meno.
		for (const [index, leaf] of this.leaves.entries())
			leaf.speed = clamp(leaf.speed + push * (0.92 - index * 0.16), -MAX_JOLT, MAX_JOLT);
	}

	openAt(first: number): void {
		this.loose = false;
		this.pace = 1;
		this.open = true;
		this.turned = clamp(first, 0, this.leaves.length);
	}

	shut(hurry = false): void {
		this.pace = hurry ? HURRY : 1;
		this.open = false;
		this.turned = 0;
		this.held = null;
	}

	turn(by: 1 | -1): boolean {
		const next = this.turned + by;
		if (next < 0 || next > this.leaves.length) return false;
		this.turned = next;
		return true;
	}

	hold(what: Held): void {
		this.loose = false;
		this.held = what;
		this.wanted = this.heldHinge()?.angle ?? 0;
	}

	pull(angle: number): void {
		this.wanted = clamp(angle, 0, COVER_OPEN);
		if (this.held === 'cover' && angle > 0.02) this.open = true;
	}

	letGo(): void {
		const held = this.heldHinge();
		if (held) {
			// Conta anche la spinta: un colpo leggero basta a voltare.
			const goes = held.angle + held.speed * 0.25 > COVER_OPEN / 2;
			if (this.held === 'cover') {
				if (goes) this.openAt(Math.max(this.turned, 0));
				else this.shut();
			} else if (typeof this.held === 'number') this.turned = goes ? this.held + 1 : this.held;
		}
		this.held = null;
	}

	step(ms: number): boolean {
		this.clapped = 0;
		// Passi corti: la molla resta stabile anche se il computer salta un fotogramma.
		const before = this.leaves.map(({ angle }) => angle);
		let left = (Math.min(ms, 100) / 1000) * this.pace;
		// Il primo fotogramma può avere lo stesso istante dell'inizio: non vuol dire che sia tutto fermo.
		let going = left <= 0;
		while (left > 0) {
			const dt = Math.min(left, 1 / 120);
			left -= dt;
			going = this.advance(dt);
		}
		const racing = this.leaves.filter(({ speed }) => Math.abs(speed) > RACING).length;
		const passed = this.leaves.filter(
			({ angle }, i) => angle > HALF_WAY !== (before[i] ?? 0) > HALF_WAY
		).length;
		this.riffled = racing > 1 ? passed : 0;
		return going;
	}

	private heldHinge(): Hinge | null {
		if (this.held === 'cover') return this.cover;
		return this.held === null ? null : (this.leaves[this.held] ?? null);
	}

	private advance(dt: number): boolean {
		let going = this.moveCover(dt);
		for (const [index, leaf] of this.leaves.entries()) {
			const limit = this.limit(index);
			going =
				this.move(leaf, Math.min(this.leafRest(index), limit), this.held === index, LEAF_PULL, dt) || going;
			// La copertina che si chiude, e le pagine sotto, spingono: nessuna le attraversa.
			if (leaf.angle > limit) {
				leaf.angle = limit;
				leaf.speed = Math.min(leaf.speed, 0);
			}
			leaf.angle = Math.max(0, leaf.angle);
			going = this.curl(leaf, index, dt) || going;
		}
		return going || this.held !== null;
	}

	private moveCover(dt: number): boolean {
		const { cover } = this;
		const rest = this.coverRest();
		// Scosso, è la mano a tenerlo stretto: si richiude in fretta, e ribatte.
		const going = this.move(cover, rest, this.held === 'cover', this.loose ? LOOSE_PULL : COVER_PULL, dt);
		if (this.loose) this.keepLoose();
		cover.angle = clamp(cover.angle, 0, COVER_OPEN);
		if (rest >= 0 || cover.angle > 0 || this.held === 'cover') return going;
		cover.speed = 0;
		cover.bend = 0;
		this.loose = false;
		return false;
	}

	private keepLoose(): void {
		const { cover } = this;
		if (cover.angle <= 0) this.clapped = Math.max(this.clapped, -cover.speed);
		if (cover.angle <= LOOSE_AT_MOST) return;
		cover.angle = LOOSE_AT_MOST;
		cover.speed = Math.min(0, cover.speed);
	}

	/** Verso il posto suo, o dietro al dito. Vero finché si muove. */
	private move(part: Hinge, rest: number, held: boolean, pull: number, dt: number): boolean {
		const goal = held ? this.wanted : rest;
		const stiff = held ? pull * 14 : pull;
		const force = (goal - part.angle) * stiff - part.speed * 2 * Math.sqrt(stiff) * DAMPING;
		part.speed += force * dt;
		part.angle += part.speed * dt;
		const bend = clamp(part.speed * (held ? FINGER_BEND : -AIR_BEND), -MAX_BEND, MAX_BEND);
		part.bend += (bend - part.bend) * (1 - Math.exp(-dt * 9));
		if (held || Math.abs(goal - part.angle) > STILL || Math.abs(part.speed) > STILL * 4) return true;
		part.angle = goal;
		part.speed = 0;
		part.bend = 0;
		return false;
	}

	/** L'angolo si arriccia sotto il dito, e si stende quando nessuno lo tocca. */
	private curl(leaf: Hinge, index: number, dt: number): boolean {
		const touched = this.open && this.nudge === index ? 1 : 0;
		const goal = this.held === index ? CURL_HELD : touched;
		leaf.curl += (goal - leaf.curl) * (1 - Math.exp(-dt * CURL_RATE));
		if (Math.abs(goal - leaf.curl) > 0.004) return true;
		leaf.curl = goal;
		return false;
	}

	/** La copertina aspetta che le pagine siano quasi tornate; poi si chiude e accompagna le ultime. */
	private coverRest(): number {
		if (this.open) return COVER_OPEN;
		if (this.nudge === 'cover') return COVER_NUDGE;
		const first = this.leaves[0];
		return first && first.angle > Math.PI * 0.62 ? COVER_OPEN : SHUT_REST;
	}

	private limit(index: number): number {
		const below = index === 0 ? this.cover.angle : (this.leaves[index - 1]?.angle ?? 0);
		return Math.max(0, below - LEAF_GAP);
	}

	private leafRest(index: number): number {
		if (index < this.turned) {
			const before = index === 0 ? this.cover.angle : (this.leaves[index - 1]?.angle ?? 0);
			return before > FOLLOW ? COVER_OPEN - (this.nudge === index ? LEAF_NUDGE : 0) : 0;
		}
		const after = this.leaves[index + 1];
		if (after && after.angle > COVER_OPEN - FOLLOW) return COVER_OPEN;
		return this.open && this.nudge === index ? LEAF_NUDGE : 0;
	}
}

export function createReading(count: number): Reading {
	return new Pages(count);
}

/**
 * Quanta luce arriva su una pagina, a questa distanza dalla cucitura (0–1), se quella davanti è aperta di tanti
 * radianti: nello spicchio stretto ne entra poca, e in fondo alla piega c'è sempre un filo d'ombra.
 */
export function wedgeLight(gap: number, along: number): number {
	const narrow = clamp(1 - gap / 2.3, 0, 1);
	return 1 - 0.46 * narrow * Math.exp(-along * 1.5) - 0.12 * Math.exp(-along * 13);
}

/** Un punto della pagina vista di taglio: dal dorso (`along` 0) al bordo libero (1). */
export interface SheetPoint {
	out: number;
	back: number;
}

/**
 * La forma di una pagina: parte piegata verso l'alto vicino alla cucitura, si stende, e la curva della corsa la porta
 * avanti o indietro. Lunga sempre uguale: la carta si piega, non si allunga. In nessun punto è più aperta di `cover`, la
 * copertina: altrimenti la bucherebbe.
 */
export function sheetShape(
	{ angle, bend }: Hinge,
	length: number,
	steps: number,
	cover = Math.PI
): SheetPoint[] {
	const points: SheetPoint[] = [{ out: 0, back: 0 }];
	// Sotto una copertina quasi chiusa non c'è posto per la piega: il foglio resta steso.
	const room = clamp((cover - 0.15) / 0.9, 0, 1);
	const side = Math.cos(angle) * room;
	let out = 0;
	let back = 0;
	for (let i = 0; i < steps; i++) {
		const u = (i + 0.5) / steps;
		const sewn = 0.34 * side * Math.exp(-u * 9);
		const direction = clamp(angle + sewn + bend * room * (u - 0.25), 0, cover);
		out += (Math.sin(direction) * length) / steps;
		back += (Math.cos(direction) * length) / steps;
		points.push({ out, back });
	}
	return points;
}

/** Quanto si arriccia al massimo l'angolo, e il raggio della curva, in lunghezze di pagina. */
const CURL_DEPTH = 0.3;
const CURL_RADIUS = 0.07;
/** La piega corre in diagonale: l'angolo libero in basso viene avanti per primo. */
const CURL_ALONG = 0.8;
const CURL_DOWN = 0.6;

/** Un punto della pagina, con la sua altezza dal piede (in lunghezze di pagina). */
export interface CurledPoint extends SheetPoint {
	up: number;
}

/**
 * Dove va un punto se l'angolo in basso si arriccia: oltre la piega la carta gira attorno a un cilindro. `null` se quel
 * punto non si muove.
 */
export function curled(
	points: readonly SheetPoint[],
	column: number,
	up: number,
	{ angle, curl }: Hinge,
	length: number
): CurledPoint | null {
	const steps = points.length - 1;
	const along = column / steps;
	const beyond = along * CURL_ALONG - up * CURL_DOWN - (CURL_ALONG - curl * CURL_DEPTH);
	if (beyond <= 0) return null;
	const turn = beyond / CURL_RADIUS;
	const rolled = turn < Math.PI ? CURL_RADIUS * Math.sin(turn) : Math.PI * CURL_RADIUS - beyond;
	const raised = turn < Math.PI ? CURL_RADIUS * (1 - Math.cos(turn)) : 2 * CURL_RADIUS;
	const back = beyond - rolled;
	const place = Math.max(0, Math.min(steps, (along - back * CURL_ALONG) * steps));
	const before = Math.min(steps - 1, Math.floor(place));
	const [a, b] = [points[before], points[before + 1]];
	if (!a || !b) return null;
	const t = place - before;
	const tangent = Math.atan2(b.out - a.out, b.back - a.back);
	// Verso chi legge: a destra è davanti al foglio, a sinistra è dietro.
	const side = angle > Math.PI / 2 ? -1 : 1;
	const lift = raised * length * side;
	return {
		out: a.out + (b.out - a.out) * t + Math.cos(tangent) * lift,
		back: a.back + (b.back - a.back) * t - Math.sin(tangent) * lift,
		up: up + back * CURL_DOWN
	};
}
