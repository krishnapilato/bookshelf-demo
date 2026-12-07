/** Opening and page-turning simulation. Angles in radians around the spine: 0 shut (right), π fully left. */

/** The open cover stops just short of flat. */
export const COVER_OPEN = 3.02;
/** Turned pages rest just above the cover. */
const LEAF_GAP = 0.012;
/** Each page starts once the previous one has passed, so they turn in sequence. */
const FOLLOW = 0.8;
/** Spring stiffness (1/s²): board is heavier than paper. */
const COVER_PULL = 15;
const LEAF_PULL = 19;
const DAMPING = 0.95;
/** Air drag bends a moving page: the free edge trails, or leads when pulled. */
const AIR_BEND = 0.24;
const FINGER_BEND = 0.3;
const MAX_BEND = 0.85;
/** Hover lift of a grabbable cover or page. */
const COVER_NUDGE = 0.24;
const LEAF_NUDGE = 0.05;
/** Corner curl time constant, and the curl kept while dragging. */
const CURL_RATE = 9;
const CURL_HELD = 0.45;
const HURRY = 1.9;
/** The cover does not brake when shutting: it claps onto the pages. */
const SHUT_REST = -0.14;
/** Max opening angle and speed (rad/s) from shaking, since the hand keeps it closed. */
const LOOSE_AT_MOST = 0.6;
const MAX_JOLT = 8;
const LOOSE_PULL = 34;
const RACING = 0.9;
const HALF_WAY = Math.PI / 2;
/** Rest thresholds for speed and distance from target. */
const STILL = 0.004;

export interface Hinge {
	angle: number;
	speed: number;
	/** Bend in radians between spine and free edge. */
	bend: number;
	/** Bottom-corner curl 0–1. */
	curl: number;
}

export type Held = 'cover' | number | null;

export interface Reading {
	readonly cover: Hinge;
	readonly leaves: readonly Hinge[];
	/** Pages on, or heading to, the left side. */
	readonly turned: number;
	readonly open: boolean;
	readonly held: Held;
	/** Hover hint on a part; null lets it settle. */
	nudge: Held;
	/** `first`: the spread to land on, skipping endpapers. */
	openAt: (first: number) => void;
	/** `hurry`: faster, before returning to the shelf. */
	shut: (hurry?: boolean) => void;
	/** False when there is no page in that direction. */
	turn: (by: 1 | -1) => boolean;
	hold: (what: Held) => void;
	pull: (angle: number) => void;
	/** Settles to the nearer side, or wherever the throw carries it. */
	letGo: () => void;
	/** False once everything is at rest. */
	step: (ms: number) => boolean;
	/** Pages that crossed the middle last step while others were also moving (a riffle). */
	readonly riffled: number;
	/** A jerk on the closed book, in rad/s: positive lifts the cover, negative slams it. */
	jolt: (push: number) => void;
	/** Cover impact speed on the pages in the last step, rad/s; 0 if none. */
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
	/** The cover is moving from a jerk rather than being opened. */
	private loose = false;
	private wanted = 0;
	private pace = 1;

	constructor(count: number) {
		this.leaves = Array.from({ length: count }, hinge);
	}

	jolt(push: number): void {
		if (push === 0 || this.open || this.held !== null || (push < 0 && !this.loose)) return;
		this.loose = true;
		this.cover.speed = clamp(this.cover.speed + push, -MAX_JOLT, MAX_JOLT);
		// The first pages follow the cover, each a little less.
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
			// Momentum counts too: a light flick is enough to turn.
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
		// Fixed small substeps keep the spring stable through dropped frames.
		const before = this.leaves.map(({ angle }) => angle);
		let left = (Math.min(ms, 100) / 1000) * this.pace;
		// A zero-length first step does not mean everything is at rest.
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
			// A closing cover pushes the pages beneath it instead of passing through them.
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
		// When shaken, the hand holds it shut: it recloses quickly and claps again.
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

	/** Springs towards its target, or follows the finger. True while moving. */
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

	private curl(leaf: Hinge, index: number, dt: number): boolean {
		const touched = this.open && this.nudge === index ? 1 : 0;
		const goal = this.held === index ? CURL_HELD : touched;
		leaf.curl += (goal - leaf.curl) * (1 - Math.exp(-dt * CURL_RATE));
		if (Math.abs(goal - leaf.curl) > 0.004) return true;
		leaf.curl = goal;
		return false;
	}

	/** The cover waits until the pages are nearly back, then shuts along with the last ones. */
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

/** Light reaching a page at `along` (0 gutter to 1 edge) when the facing leaf is `gap` radians away. */
export function wedgeLight(gap: number, along: number): number {
	const narrow = clamp(1 - gap / 2.3, 0, 1);
	return 1 - 0.46 * narrow * Math.exp(-along * 1.5) - 0.12 * Math.exp(-along * 13);
}

/** A point of the page cross-section. */
export interface SheetPoint {
	out: number;
	back: number;
}

/**
 * Page cross-section: curved up near the gutter, then flat, bent by motion. Length is preserved (paper bends, it does
 * not stretch) and no point opens past `cover`, which it would otherwise pierce.
 */
export function sheetShape(
	{ angle, bend }: Hinge,
	length: number,
	steps: number,
	cover = Math.PI
): SheetPoint[] {
	const points: SheetPoint[] = [{ out: 0, back: 0 }];
	// Under a nearly shut cover there is no room to bend.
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

/** Max curl and curl radius, in page lengths. */
const CURL_DEPTH = 0.3;
const CURL_RADIUS = 0.07;
/** The fold runs diagonally, so the free bottom corner leads. */
const CURL_ALONG = 0.8;
const CURL_DOWN = 0.6;

/** A page point with its height from the foot, in page lengths. */
export interface CurledPoint extends SheetPoint {
	up: number;
}

/** Where a point goes when the bottom corner curls around a cylinder past the fold; `null` if unaffected. */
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
	// Towards the reader: in front of the leaf on the right, behind it on the left.
	const side = angle > Math.PI / 2 ? -1 : 1;
	const lift = raised * length * side;
	return {
		out: a.out + (b.out - a.out) * t + Math.cos(tangent) * lift,
		back: a.back + (b.back - a.back) * t - Math.sin(tangent) * lift,
		up: up + back * CURL_DOWN
	};
}
