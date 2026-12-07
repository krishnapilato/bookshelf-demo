/** The picked book in 3D: flies from the shelf into the dialog and back, and can be turned and opened in hand. */
import * as THREE from 'three';
import { FIRST_SPREAD, LEAVES } from '#lib/catalog/pages.ts';
import type { ShelfItem } from '#lib/catalog/shelf.ts';
import { followPlace } from '#lib/motion/follow.ts';
import { easeInOutCubic, easeInOutSine, gesture } from './gesture.ts';
import { getHandStage, type HandStage } from './hand-stage.ts';
import type { HandBook } from './hand-book.ts';
import { KG_PER_METRE } from './measures.ts';
import { heaviness, pushIn, thicknessOf } from './motion.ts';
import { inHand, lifted, metres, poseAt, seamX, standing, type Leg, type Pose } from './pose.ts';
import type { BookEvent, BookModels, Felt, Flight3D, Grip } from './held-book.ts';
import { createReading, type Held } from './reading.ts';
import { Shake } from './shake.ts';
import { createSpin, shortest } from './spin.ts';

/** Timings for an average book. */
const LEAN_MS = 330;
const SWEEP_MS = 1000;
const RETURN_MS = 620;
/** Safety net: return to the shelf even if the cover never reports shut. */
const SHUT_AT_MOST_MS = 5000;
/** Time constant for turning frontal on open and back to three-quarters on shut. */
const FACING_MS = 260;
/** Cover angle considered shut. */
const SHUT_ANGLE = 0.014;
const MAX_ZOOM = 2.4;
const ZOOM_MS = 110;
const FACING_UNTIL = 0.7;
const HINT_MS = 620;
/** Page width relative to book height. */
const PAGE_WIDTH = 0.64;
/** Grab margin around the pages, since perspective enlarges them. */
const AROUND = 1.2;
/** Grabbing past this point takes the cover; nearer the spine it turns the book. */
const COVER_EDGE = -0.42;
/** Audible thresholds for cover claps and page flutter, and the flutter rate limit. */
const CLAP_HEARD = 0.9;
const FLUTTER_HEARD = 0.35;
const FLUTTER_EVERY_MS = 95;

const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

class HeldBook implements Flight3D {
	private readonly reading = createReading(LEAVES);
	private readonly spin;
	private readonly shake = new Shake();
	private readonly thickness: number;
	private readonly heavy: number;
	private readonly proportion: number;
	private pose: Pose | null = null;
	private readonly raycaster = new THREE.Raycaster();
	private readonly pointer = new THREE.Vector2();
	/** 0 three-quarter view, 1 frontal and open. */
	private facing = 0;
	private coasting = false;
	private near = 1;
	private nearGoal = 1;
	private wasShut = true;
	private generation = 0;
	private moving = false;
	private lastFrame = 0;
	private lastFlutter = 0;
	private finishPlay: (() => void) | undefined;
	private onshut: (() => void) | undefined;
	/** The dialog slot; null while flying. */
	private place: HTMLElement | null = null;
	private stopFollowing: (() => void) | undefined;
	private disposed = false;

	constructor(
		private readonly stage: HandStage,
		private readonly book: HandBook,
		item: ShelfItem,
		private readonly onpage: () => void,
		private readonly onevent: (what: BookEvent, felt: Felt) => void
	) {
		this.thickness = thicknessOf(item.spine);
		this.heavy = heaviness(item.spine);
		this.proportion = item.spine.width / item.spine.height;
		this.spin = createSpin(this.thickness * KG_PER_METRE);
	}

	private tell(what: BookEvent, force = 1): void {
		const x = this.pose ? (this.pose.x / window.innerWidth) * 2 - 1 : 0;
		this.onevent(what, { x, heavy: this.heavy, force });
	}

	get page(): number | null {
		return this.reading.open ? this.reading.turned : null;
	}

	private render(pose: Pose): void {
		const { canvas } = this.stage;
		if (this.disposed || !canvas) return;
		this.pose = pose;
		this.book.place(pose, this.reading, canvas.clientWidth, canvas.clientHeight);
		this.stage.draw();
	}

	private play(legs: Leg[]): Promise<void> {
		this.stopFollowing?.();
		this.coasting = false;
		this.place = null;
		this.finishPlay?.();
		return new Promise((done) => {
			this.finishPlay = done;
			let start = performance.now();
			let index = 0;
			let last = start;
			this.stage.run(this, (now) => {
				const ms = now - last;
				this.reading.step(ms);
				this.swing(ms);
				last = now;
				let leg = legs[index];
				if (leg && now - start >= leg.motion.duration) {
					start += leg.motion.duration;
					index++;
					leg = legs[index];
				}
				const end = legs.at(-1);
				if (leg) {
					this.render(poseAt(leg, now - start));
					return true;
				}
				if (end) this.render(end.to);
				this.finishPlay = undefined;
				done();
				return false;
			});
			this.moving = false;
		});
	}

	private swing(ms: number): boolean {
		return this.pose ? this.book.swing(ms, this.pose) : false;
	}

	private draw(): void {
		if (!this.place) return;
		const rect = this.place.getBoundingClientRect();
		const pose = inHand(rect, this.proportion, this.spin.turn, this.facing);
		const middle = rect.left + rect.width / 2;
		this.render({
			...pose,
			x: middle + (pose.x - middle) * this.near + this.shake.x,
			y: pose.y + this.shake.y,
			swing: this.shake.roll,
			thickness: pose.thickness * this.near,
			height: pose.height * this.near
		});
	}

	/** Runs the in-hand loop only while something is moving. */
	private animate(): void {
		if (this.moving || !this.place) return;
		this.moving = true;
		this.lastFrame = performance.now();
		this.stage.run(this, (now) => {
			const ms = Math.max(0, now - this.lastFrame);
			this.lastFrame = now;
			if (this.coasting) this.coasting = this.spin.coast(ms);
			const push = this.shake.step(this.spin.turn, ms);
			this.reading.jolt(push);
			const reading = this.reading.step(ms);
			this.hearShake(push, now);
			this.noticeShut();
			if (this.reading.riffled > 0) this.tell('riffle');
			// Turn back to three-quarters only once nearly shut, or the open cover would leave the screen.
			const goal = this.reading.open || this.reading.cover.angle > FACING_UNTIL ? 1 : 0;
			this.facing += (goal - this.facing) * (1 - Math.exp(-ms / FACING_MS));
			const turning = Math.abs(goal - this.facing) > 0.0005;
			if (!turning) this.facing = goal;
			this.near += (this.nearGoal - this.near) * (1 - Math.exp(-ms / ZOOM_MS));
			const zooming = Math.abs(this.nearGoal - this.near) > 0.001;
			if (!zooming) this.near = this.nearGoal;
			this.draw();
			this.moving = [this.coasting, reading, turning, zooming, this.swing(ms), this.shake.moving].some(
				Boolean
			);
			return this.moving;
		});
	}

	private hearShake(push: number, now: number): void {
		const { clapped } = this.reading;
		if (clapped > CLAP_HEARD) this.tell('shut', Math.min(0.8, clapped / 9));
		else if (Math.abs(push) > FLUTTER_HEARD && now - this.lastFlutter > FLUTTER_EVERY_MS) {
			this.lastFlutter = now;
			this.tell('riffle', Math.min(1, 0.25 + Math.abs(push) / 2));
		}
	}

	private noticeShut(): void {
		const shut = !this.reading.open && this.reading.cover.angle < SHUT_ANGLE;
		if (shut && !this.wasShut) this.tell('shut');
		// The hover nudge of the cover is not an opening.
		this.wasShut = this.wasShut ? this.reading.cover.angle < 0.4 : shut;
		if (!shut) return;
		this.onshut?.();
		this.onshut = undefined;
	}

	/** Tracks the slot so the book follows layout and viewport changes. */
	private follow(landing: HTMLElement): void {
		this.place = landing;
		this.stopFollowing = followPlace(landing, () => {
			if (!this.moving && !this.disposed) this.draw();
		});
	}

	async flyIn(shelf: DOMRect, landing: HTMLElement, tilted: boolean): Promise<void> {
		const run = ++this.generation;
		const start = standing(shelf, tilted ? 1 : 0);
		// The first frame matches the shelf book, so any delay shows no jump.
		this.render(start);
		const out = lifted({ ...start, tilt: 1 });
		const end = inHand(landing.getBoundingClientRect(), this.proportion, this.spin.turn);
		const { thickness } = this;
		this.tell('lift');
		await this.play([
			{ from: start, to: out, motion: gesture(thickness, LEAN_MS, easeInOutSine) },
			{ from: out, to: end, motion: gesture(thickness, SWEEP_MS, easeInOutCubic, metres(out, end)) }
		]);
		if (this.disposed || run !== this.generation) return;
		this.tell('land');
		this.follow(landing);
		void this.book.dressPages();
		this.animate();
	}

	async flyBack(shelf: DOMRect, landing: HTMLElement): Promise<void> {
		this.generation++;
		const end = standing(shelf, 0);
		const now = this.pose ?? inHand(landing.getBoundingClientRect(), this.proportion, this.spin.turn);
		const from = { ...now, yaw: shortest(now.yaw) };
		const out = lifted({ ...end, tilt: 1 });
		const back = gesture(this.thickness, RETURN_MS, easeInOutCubic, metres(from, out));
		setTimeout(() => {
			if (!this.disposed) this.tell('slide');
		}, back.duration);
		await this.play([
			{ from, to: out, motion: back },
			{ from: out, to: end, motion: pushIn(this.thickness) }
		]);
		if (!this.disposed) this.tell('home');
	}

	drag(dx: number, dy: number, ms: number): void {
		this.coasting = false;
		this.spin.drag(dx, dy, ms);
		this.draw();
		this.animate();
	}

	hold(): void {
		this.coasting = false;
		this.spin.hold();
	}

	release(): void {
		this.coasting = true;
		this.animate();
	}

	reset(): void {
		this.coasting = false;
		this.shake.forget();
		this.spin.reset();
		if (!this.moving) this.draw();
	}

	zoom(by: number): void {
		this.nearGoal = Math.min(MAX_ZOOM, Math.max(1, this.nearGoal * by));
		this.animate();
	}

	private changed(): void {
		this.onpage();
		this.animate();
	}

	open(): void {
		if (!this.place) return;
		this.coasting = false;
		this.reading.nudge = null;
		void this.book.dressPages(true);
		this.tell('open');
		this.reading.openAt(FIRST_SPREAD);
		this.changed();
	}

	async shutFully(): Promise<void> {
		this.shut(true);
		if (this.reading.cover.angle < SHUT_ANGLE && this.near === 1) return;
		await Promise.race([new Promise<void>((done) => (this.onshut = done)), wait(SHUT_AT_MOST_MS)]);
	}

	shut(hurry = false): void {
		this.reading.nudge = null;
		this.nearGoal = 1;
		this.reading.shut(hurry);
		this.changed();
	}

	turnPage(by: 1 | -1): void {
		if (this.reading.turn(by)) this.tell('page');
		else if (by < 0) this.reading.shut();
		this.changed();
	}

	private partAt(x: number, y: number): Held | 'book' {
		const { pose } = this;
		if (!this.place || !pose) return null;
		if (!this.reading.open) {
			const hit = this.hit(x, y);
			if (!hit) return null;
			return hit.edge ? 'cover' : 'book';
		}
		// Nothing to grab around the open book; a tap there closes the dialog.
		const beside = Math.abs(x - seamX(pose)) > PAGE_WIDTH * pose.height * AROUND;
		if (beside || Math.abs(y - pose.y) > (pose.height / 2) * AROUND) return null;
		const { turned } = this.reading;
		if (x >= seamX(pose)) return turned < LEAVES ? turned : null;
		return turned > 0 ? turned - 1 : 'cover';
	}

	grasp(x: number, y: number): Grip {
		const held = this.partAt(x, y);
		this.reading.nudge = null;
		if (held === null || held === 'book') return held;
		this.hold();
		this.reading.hold(held);
		void this.book.dressPages(true);
		return 'part';
	}

	hover(x: number, y: number): boolean {
		const part = this.partAt(x, y);
		// A tap anywhere on the closed book opens it, so hint with the cover.
		const nudge = part === 'book' ? 'cover' : part;
		if (nudge !== this.reading.nudge) {
			this.reading.nudge = this.reading.open && nudge === 'cover' ? null : nudge;
			this.animate();
		}
		return part !== null;
	}

	unhover(): void {
		if (this.reading.nudge === null) return;
		this.reading.nudge = null;
		this.animate();
	}

	hint(): void {
		if (!this.place || this.reading.open || this.reading.held !== null) return;
		this.reading.nudge = 'cover';
		this.animate();
		setTimeout(() => {
			if (!this.disposed) this.unhover();
		}, HINT_MS);
	}

	private hit(x: number, y: number): { edge: boolean } | null {
		const { canvas } = this.stage;
		if (!canvas) return null;
		this.pointer.set((x / canvas.clientWidth) * 2 - 1, 1 - (y / canvas.clientHeight) * 2);
		this.raycaster.setFromCamera(this.pointer, this.book.camera);
		const touched = this.book.pages.touched(this.raycaster.ray);
		return touched === undefined ? null : { edge: touched !== null && touched < COVER_EDGE };
	}

	pull(x: number): void {
		const { pose } = this;
		if (!pose) return;
		const wasOpen = this.reading.open;
		const reach = (x - seamX(pose)) / (PAGE_WIDTH * pose.height);
		this.reading.pull(Math.acos(Math.min(1, Math.max(-1, reach))));
		if (this.reading.open === wasOpen) this.animate();
		else this.changed();
	}

	letGo(): void {
		const { turned } = this.reading;
		const wasClosed = this.reading.held === 'cover' && turned === 0;
		this.reading.letGo();
		if (wasClosed && this.reading.open) {
			this.tell('open');
			this.reading.openAt(FIRST_SPREAD);
		} else if (this.reading.open && this.reading.turned !== turned) this.tell('page');
		this.changed();
	}

	dispose(): void {
		this.disposed = true;
		this.generation++;
		this.stopFollowing?.();
		this.stage.halt(this);
		this.finishPlay?.();
		this.onshut?.();
		this.stage.giveBack(this.book);
	}
}

/** `onpage` fires on open, shut and page turns; `onevent` on audible contacts. */
export async function createFlight(
	canvas: HTMLCanvasElement,
	models: BookModels,
	item: ShelfItem,
	onpage: () => void,
	onevent: (what: BookEvent, felt: Felt) => void
): Promise<Flight3D> {
	const stage = await getHandStage(models);
	stage.canvas = canvas;
	return new HeldBook(stage, await stage.borrow(item), item, onpage, onevent);
}
