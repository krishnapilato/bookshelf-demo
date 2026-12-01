/**
 * Il libro estratto, in 3D: vola dallo scaffale alla scheda e ritorno, in mano si gira e si apre. Stesso modello,
 * stesse luci, ombra compresa. La superficie copre tutta la finestra dentro la <dialog>.
 */
import * as THREE from 'three';
import { FIRST_SPREAD, LEAVES } from '#lib/catalog/pages.ts';
import type { ShelfItem } from '#lib/catalog/shelf.ts';
import {
	addLights,
	alignCamera,
	createBook,
	createBookKit,
	fitShadows,
	LEAN,
	loadBookModel,
	placeLights,
	TILT
} from './book-model.ts';
import { followPlace } from '#lib/motion/follow.ts';
import { getEngine, type Engine } from './engine.ts';
import { easeInOutCubic, easeInOutSine, gesture } from './gesture.ts';
import { KG_PER_METRE, MODEL_DEPTH } from './measures.ts';
import { pushIn, thicknessOf } from './motion.ts';
import { createOpenBook, type OpenBook } from './open-book.ts';
import { EYE_HEIGHT, inHand, lifted, metres, poseAt, seamX, standing, type Leg, type Pose } from './pose.ts';
import type { BookEvent, BookModels, Flight3D, Grip } from './held-book.ts';
import { createReading, type Held } from './reading.ts';
import { createSpin, shortest } from './spin.ts';

/** I tempi, per un libro medio: si sporge, poi arriva in mano già di tre quarti. E al ritorno. */
const LEAN_MS = 330;
const SWEEP_MS = 1000;
const RETURN_MS = 620;
/** Se qualcosa impedisse al libro di chiudersi, dopo questo tempo torna comunque al suo posto. */
const SHUT_AT_MOST_MS = 5000;
/** In quanto il libro si mette di fronte quando si apre, e torna di tre quarti quando si chiude (costante di tempo). */
const FACING_MS = 260;
/** La copertina è chiusa: l'ultimo soffio si posa già in volo. */
const SHUT_ANGLE = 0.014;
/** Fin dove si avvicina, e in quanto ci arriva. */
const MAX_ZOOM = 2.4;
const ZOOM_MS = 110;
const FACING_UNTIL = 0.7;
/** Quanto resta sollevata la copertina, quando fa capire che si apre. */
const HINT_MS = 620;
/** Quanto è larga una pagina, rispetto all'altezza del libro. */
const PAGE_WIDTH = 0.64;
/** Quanto oltre le pagine si possono ancora prendere: la prospettiva le avvicina. */
const AROUND = 1.2;
/** La copertina si afferra dal bordo: più in qua, si gira il libro. */
const COVER_EDGE = -0.42;

const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/** Scarica in anticipo ciò che serve al primo volo. Se non arriva, se ne accorgerà il volo. */
export async function prepareFlight(models: BookModels): Promise<void> {
	await Promise.all([getEngine(models.shelf), loadBookModel(models.hand)]).catch(() => undefined);
}

class HeldBook implements Flight3D {
	private readonly scene = new THREE.Scene();
	private readonly camera = new THREE.PerspectiveCamera();
	private readonly lights = addLights(this.scene);
	private readonly center = new THREE.Group();
	private readonly hinge = new THREE.Group();
	private readonly kit;
	private readonly book;
	private readonly pages: OpenBook;
	private readonly reading = createReading(LEAVES);
	private readonly spin;
	private readonly thickness: number;
	private readonly proportion: number;
	private size = { width: 0, height: 0 };
	private pose: Pose | null = null;
	/** 0 di tre quarti, 1 di fronte e aperto. */
	private facing = 0;
	private coasting = false;
	private near = 1;
	private nearGoal = 1;
	private wasShut = true;
	private generation = 0;
	private frame = 0;
	private lastFrame = 0;
	private finishPlay: (() => void) | undefined;
	/** Chiamata quando la copertina, chiudendosi, tocca le pagine. */
	private onshut: (() => void) | undefined;
	/** Il posto del libro nella scheda; null finché non ci è arrivato, e di nuovo quando riparte. */
	private place: HTMLElement | null = null;
	private stopFollowing: (() => void) | undefined;
	private disposed = false;

	constructor(
		private readonly canvas: HTMLCanvasElement,
		private readonly engine: Engine,
		model: THREE.Group,
		item: ShelfItem,
		private readonly onpage: () => void,
		private readonly onevent: (what: BookEvent) => void
	) {
		this.kit = createBookKit(engine.renderer, model);
		this.book = createBook(this.kit, item);
		this.pages = createOpenBook(this.book, item, this.kit.anisotropy);
		this.thickness = thicknessOf(item.spine);
		this.proportion = item.spine.width / item.spine.height;
		this.spin = createSpin(this.thickness * KG_PER_METRE);
		// I fogli sono sottili: senza questo margine si farebbero ombra da soli, a puntini.
		for (const light of this.lights) light.shadow.normalBias = 8;
		// Due perni: il centro per volare e ruotare, lo spigolo in basso per piegarsi come sullo scaffale.
		this.hinge.add(this.book.root);
		this.center.add(this.hinge);
		this.scene.add(this.center);
	}

	/** Shader e texture si preparano prima del decollo, in parallelo: il primo fotogramma del volo non blocca. */
	async prepare(): Promise<void> {
		const view = this.canvas.getBoundingClientRect();
		alignCamera(this.camera, view.width, view.height, EYE_HEIGHT);
		const { renderer } = this.engine;
		for (const material of this.book.materials) if (material.map) renderer.initTexture(material.map);
		await renderer.compileAsync(this.scene, this.camera);
	}

	get page(): number | null {
		return this.reading.open ? this.reading.turned : null;
	}

	private render(pose: Pose): void {
		if (this.disposed) return;
		this.pose = pose;
		const { width, height } = this.canvas.getBoundingClientRect();
		if (width !== this.size.width || height !== this.size.height) {
			this.size = { width, height };
			fitShadows(this.lights, width, height);
		}
		alignCamera(this.camera, width, height, pose.eyeHeight);
		this.center.position.set(
			pose.x - width / 2,
			height / 2 - pose.y,
			pose.z + LEAN * pose.height * pose.tilt
		);
		this.center.rotation.set(pose.pitch, pose.yaw + pose.swing * 0.8, -pose.swing * 0.35);
		this.hinge.position.set(0, -pose.height / 2, (MODEL_DEPTH / 2) * pose.height * pose.held);
		this.hinge.rotation.x = TILT * pose.tilt;
		this.pages.place(this.reading, pose.thickness, pose.height);
		placeLights(this.lights, this.center.position.y - pose.height / 2);
		this.engine.drawScene(this.canvas, this.scene, this.camera);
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
			const tick = (now: number) => {
				this.reading.step(now - last);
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
					this.frame = requestAnimationFrame(tick);
					return;
				}
				if (end) this.render(end.to);
				this.frame = 0;
				this.finishPlay = undefined;
				done();
			};
			cancelAnimationFrame(this.frame);
			this.frame = requestAnimationFrame(tick);
		});
	}

	private draw(): void {
		if (!this.place) return;
		const rect = this.place.getBoundingClientRect();
		const pose = inHand(rect, this.proportion, this.spin.turn, this.facing);
		const middle = rect.left + rect.width / 2;
		this.render({
			...pose,
			x: middle + (pose.x - middle) * this.near,
			thickness: pose.thickness * this.near,
			height: pose.height * this.near
		});
	}

	/** In mano si ridisegna solo finché qualcosa si muove: il giro, la copertina, le pagine. */
	private animate(): void {
		if (this.frame || !this.place) return;
		this.lastFrame = performance.now();
		const step = (now: number) => {
			const ms = now - this.lastFrame;
			this.lastFrame = now;
			if (this.coasting) this.coasting = this.spin.coast(ms);
			const reading = this.reading.step(ms);
			this.noticeShut();
			if (this.reading.riffled > 0) this.onevent('riffle');
			// Torna di tre quarti solo a copertina quasi chiusa: prima, aperta, uscirebbe dallo schermo.
			const goal = this.reading.open || this.reading.cover.angle > FACING_UNTIL ? 1 : 0;
			this.facing += (goal - this.facing) * (1 - Math.exp(-ms / FACING_MS));
			const turning = Math.abs(goal - this.facing) > 0.0005;
			if (!turning) this.facing = goal;
			this.near += (this.nearGoal - this.near) * (1 - Math.exp(-ms / ZOOM_MS));
			const zooming = Math.abs(this.nearGoal - this.near) > 0.001;
			if (!zooming) this.near = this.nearGoal;
			this.draw();
			this.frame = [this.coasting, reading, turning, zooming].some(Boolean) ? requestAnimationFrame(step) : 0;
		};
		this.frame = requestAnimationFrame(step);
	}

	/** La copertina ha toccato le pagine. */
	private noticeShut(): void {
		const shut = !this.reading.open && this.reading.cover.angle < SHUT_ANGLE;
		if (shut && !this.wasShut) this.onevent('shut');
		// Il cenno della copertina non è un'apertura.
		this.wasShut = this.wasShut ? this.reading.cover.angle < 0.4 : shut;
		if (!shut) return;
		this.onshut?.();
		this.onshut = undefined;
	}

	/** Atterrato, il libro segue il suo posto: se la finestra cambia, cambia anche lui. */
	private follow(landing: HTMLElement): void {
		this.place = landing;
		this.stopFollowing = followPlace(landing, () => {
			if (!this.frame && !this.disposed) this.draw();
		});
	}

	async flyIn(shelf: DOMRect, landing: HTMLElement, tilted: boolean): Promise<void> {
		const run = ++this.generation;
		const start = standing(shelf, tilted ? 1 : 0);
		// Il primo fotogramma coincide col libro sullo scaffale: se tarda, non si vede nessun salto.
		this.render(start);
		const out = lifted({ ...start, tilt: 1 });
		const end = inHand(landing.getBoundingClientRect(), this.proportion, this.spin.turn);
		const { thickness } = this;
		this.onevent('lift');
		await this.play([
			{ from: start, to: out, motion: gesture(thickness, LEAN_MS, easeInOutSine) },
			{ from: out, to: end, motion: gesture(thickness, SWEEP_MS, easeInOutCubic, metres(out, end)) }
		]);
		if (this.disposed || run !== this.generation) return;
		this.onevent('land');
		this.follow(landing);
	}

	async flyBack(shelf: DOMRect, landing: HTMLElement): Promise<void> {
		this.generation++;
		const end = standing(shelf, 0);
		const now = this.pose ?? inHand(landing.getBoundingClientRect(), this.proportion, this.spin.turn);
		const from = { ...now, yaw: shortest(now.yaw) };
		const out = lifted({ ...end, tilt: 1 });
		const back = gesture(this.thickness, RETURN_MS, easeInOutCubic, metres(from, out));
		// Infilandosi tra i vicini, la tela striscia sulla tela.
		setTimeout(() => {
			if (!this.disposed) this.onevent('slide');
		}, back.duration);
		await this.play([
			{ from, to: out, motion: back },
			{ from: out, to: end, motion: pushIn(this.thickness) }
		]);
		if (!this.disposed) this.onevent('home');
	}

	drag(dx: number, dy: number, ms: number): void {
		this.coasting = false;
		this.spin.drag(dx, dy, ms);
		if (!this.frame) this.draw();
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
		this.spin.reset();
		if (!this.frame) this.draw();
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
		this.onevent('open');
		this.reading.openAt(FIRST_SPREAD);
		this.changed();
	}

	async shutFully(): Promise<void> {
		this.shut();
		if (this.reading.cover.angle < SHUT_ANGLE && this.near === 1) return;
		await Promise.race([new Promise<void>((done) => (this.onshut = done)), wait(SHUT_AT_MOST_MS)]);
	}

	shut(): void {
		this.reading.nudge = null;
		this.nearGoal = 1;
		this.reading.shut();
		this.changed();
	}

	turnPage(by: 1 | -1): void {
		if (this.reading.turn(by)) this.onevent('page');
		else if (by < 0) this.reading.shut();
		this.changed();
	}

	/** Cosa c'è in questo punto: la copertina, una pagina, il libro, o niente. */
	private partAt(x: number, y: number): Held | 'book' {
		const { pose } = this;
		if (!this.place || !pose) return null;
		if (!this.reading.open) {
			const hit = this.hit(x, y);
			if (!hit) return null;
			return hit.edge ? 'cover' : 'book';
		}
		// Attorno al libro aperto non c'è niente da prendere: un tocco lì chiude la scheda.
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
		return 'part';
	}

	hover(x: number, y: number): boolean {
		const part = this.partAt(x, y);
		// Chiuso, tutto il libro si apre con un tocco: si solleva comunque la copertina.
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

	/** Il dito è sul libro? E sul bordo della copertina, da dove si apre? */
	private hit(x: number, y: number): { edge: boolean } | null {
		const view = this.canvas.getBoundingClientRect();
		const point = new THREE.Vector2((x / view.width) * 2 - 1, 1 - (y / view.height) * 2);
		const ray = new THREE.Raycaster();
		ray.setFromCamera(point, this.camera);
		const [first] = ray.intersectObject(this.book.root, true);
		if (!first) return null;
		const local = this.pages.cover.worldToLocal(first.point.clone());
		let onCover = false;
		first.object.traverseAncestors((node) => {
			onCover ||= node === this.pages.cover;
		});
		onCover ||= first.object === this.pages.cover;
		return { edge: onCover && local.z < COVER_EDGE };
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
			this.onevent('open');
			this.reading.openAt(FIRST_SPREAD);
		} else if (this.reading.open && this.reading.turned !== turned) this.onevent('page');
		this.changed();
	}

	dispose(): void {
		this.disposed = true;
		this.generation++;
		this.stopFollowing?.();
		cancelAnimationFrame(this.frame);
		this.finishPlay?.();
		this.onshut?.();
		this.pages.dispose();
		this.book.dispose();
		this.kit.dispose();
		for (const light of this.lights) light.shadow.dispose();
	}
}

/** `onpage` avvisa quando il libro si apre, si chiude o cambia pagina; `onevent` quando qualcosa tocca qualcosa. */
export async function createFlight(
	canvas: HTMLCanvasElement,
	models: BookModels,
	item: ShelfItem,
	onpage: () => void,
	onevent: (what: BookEvent) => void
): Promise<Flight3D> {
	const [engine, model] = await Promise.all([getEngine(models.shelf), loadBookModel(models.hand)]);
	const held = new HeldBook(canvas, engine, model, item, onpage, onevent);
	await held.prepare();
	return held;
}
