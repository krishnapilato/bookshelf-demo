/**
 * Il volo del libro in 3D, dallo scaffale alla scheda e ritorno: stesso modello, stesse luci,
 * ombra compresa. Il canvas copre tutta la finestra dentro la <dialog>.
 */
import * as THREE from 'three';
import type { ShelfItem } from '#lib/catalog/shelf.ts';
import { BOOK_HEIGHT_M, KG_PER_METRE, MODEL_DEPTH } from './measures.ts';
import { easeInOutCubic, easeInOutSine, gesture } from './gesture.ts';
import { pushIn, thicknessOf, type Motion } from './motion.ts';
import {
	addLights,
	alignCamera,
	createBook,
	createBookKit,
	createRenderer,
	fitShadows,
	LEAN,
	loadBookModel,
	matchingEyeHeight,
	placeLights,
	sizeBook,
	TILT,
	VIEW_HEIGHT
} from './book-model.ts';
import { createSpin, shortest, type Spin, type Turn } from './spin.ts';

/** Una posa: centro in pixel della finestra, misure, piega verso chi guarda (0–1) e giro (radianti). */
interface Pose {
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
interface Leg {
	from: Pose;
	to: Pose;
	motion: Motion;
}

export interface Flight3D {
	/** `landing` è il posto del libro nella scheda: una volta atterrato, il libro lo segue. */
	flyIn: (shelf: DOMRect, landing: HTMLElement, tilted: boolean) => Promise<void>;
	flyBack: (shelf: DOMRect, landing: HTMLElement) => Promise<void>;
	/** Con il libro in mano: trascinarlo, tenerlo fermo, lasciarlo andare, rimetterlo di tre quarti. */
	drag: (dx: number, dy: number, ms: number) => void;
	hold: () => void;
	release: () => void;
	reset: () => void;
	dispose: () => void;
}

/** I tempi, per un libro medio: si sporge, poi arriva in mano già di tre quarti. E al ritorno. */
const LEAN_MS = 330;
const SWEEP_MS = 1000;
const RETURN_MS = 620;

/** Nella scheda lo sguardo è all'altezza del centro del libro. */
const EYE_HEIGHT = 0;

const mix = (a: number, b: number, t: number) => a + (b - a) * t;

function standing(rect: DOMRect, tilt: number): Pose {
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
function lifted(pose: Pose): Pose {
	return {
		...pose,
		y: pose.y - 40,
		z: pose.z + 160,
		thickness: pose.thickness * 1.08,
		height: pose.height * 1.08
	};
}

/** In mano a chi guarda: in piedi, girato come lo si vuole, alto quanto il posto che ha nella scheda. */
function inHand(rect: DOMRect, proportion: number, turn: Turn): Pose {
	return {
		x: rect.left + rect.width / 2,
		y: rect.top + rect.height / 2,
		z: 0,
		thickness: rect.height * proportion,
		height: rect.height,
		tilt: 0,
		yaw: turn.yaw,
		pitch: turn.pitch,
		held: 1,
		swing: 0,
		eyeHeight: EYE_HEIGHT
	};
}

function poseAt({ from, to, motion }: Leg, ms: number): Pose {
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
function metres(a: Pose, b: Pose): number {
	return (Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) / Math.min(a.height, b.height)) * BOOK_HEIGHT_M;
}

/** Scarica in anticipo ciò che serve al primo volo. Se non arriva, se ne accorgerà il volo. */
export async function prepareFlight(modelUrl: string): Promise<void> {
	await loadBookModel(modelUrl).catch(() => undefined);
}

export async function createFlight(
	canvas: HTMLCanvasElement,
	modelUrl: string,
	item: ShelfItem
): Promise<Flight3D> {
	const model = await loadBookModel(modelUrl);
	const renderer = createRenderer(canvas);
	const scene = new THREE.Scene();
	const camera = new THREE.PerspectiveCamera();
	const lights = addLights(scene);
	const kit = createBookKit(renderer, model);
	const book = createBook(kit, item);
	const thickness = thicknessOf(item.spine);
	const proportion = item.spine.width / item.spine.height;
	const spin: Spin = createSpin(thickness * KG_PER_METRE);

	// Due perni: il centro per volare e ruotare, lo spigolo in basso per piegarsi come sullo scaffale.
	const center = new THREE.Group();
	const hinge = new THREE.Group();
	hinge.add(book.root);
	center.add(hinge);
	scene.add(center);

	let width = 0;
	let height = 0;
	let currentPose: Pose | null = null;
	let generation = 0;
	let finishPlay: (() => void) | undefined;
	let followFrame = 0;
	let spinFrame = 0;
	/** Il posto del libro nella scheda; null finché non ci è arrivato, e di nuovo quando riparte. */
	let place: HTMLElement | null = null;
	let stopFollowing: (() => void) | undefined;
	let disposed = false;

	function render(pose: Pose): void {
		if (disposed) return;
		currentPose = pose;
		const view = canvas.getBoundingClientRect();
		if (view.width !== width || view.height !== height) {
			width = view.width;
			height = view.height;
			renderer.setSize(width, height, false);
			fitShadows(lights, width, height);
		}
		alignCamera(camera, width, height, pose.eyeHeight);
		center.position.set(pose.x - width / 2, height / 2 - pose.y, pose.z + LEAN * pose.height * pose.tilt);
		center.rotation.set(pose.pitch, pose.yaw + pose.swing * 0.8, -pose.swing * 0.35);
		hinge.position.set(0, -pose.height / 2, (MODEL_DEPTH / 2) * pose.height * pose.held);
		hinge.rotation.x = TILT * pose.tilt;
		sizeBook(book, pose.thickness, pose.height);
		placeLights(lights, center.position.y - pose.height / 2);
		renderer.render(scene, camera);
	}

	function play(legs: Leg[]): Promise<void> {
		stopFollowing?.();
		stopSpinning();
		place = null;
		finishPlay?.();
		return new Promise((done) => {
			finishPlay = done;
			let start = performance.now();
			let index = 0;
			renderer.setAnimationLoop((now) => {
				let leg = legs[index];
				if (leg && now - start >= leg.motion.duration) {
					start += leg.motion.duration;
					index++;
					leg = legs[index];
				}
				const last = legs.at(-1);
				if (leg) {
					render(poseAt(leg, now - start));
					return;
				}
				if (last) render(last.to);
				renderer.setAnimationLoop(null);
				finishPlay = undefined;
				done();
			});
		});
	}

	function stopSpinning(): void {
		cancelAnimationFrame(spinFrame);
		spinFrame = 0;
	}

	function drawInHand(): void {
		if (place) render(inHand(place.getBoundingClientRect(), proportion, spin.turn));
	}

	/** Lasciato andare: si ridisegna solo finché gira. */
	function coast(): void {
		stopSpinning();
		let last = performance.now();
		const step = (now: number) => {
			const going = spin.coast(now - last);
			last = now;
			drawInHand();
			spinFrame = going ? requestAnimationFrame(step) : 0;
		};
		spinFrame = requestAnimationFrame(step);
	}

	/** Atterrato, il libro segue il suo posto: se la finestra cambia, cambia anche lui. */
	function follow(landing: HTMLElement): void {
		place = landing;
		let last = '';
		const update = () => {
			followFrame = 0;
			const rect = landing.getBoundingClientRect();
			const where = [
				rect.left,
				rect.top,
				rect.width,
				rect.height,
				window.innerWidth,
				window.innerHeight
			].join();
			if (where === last) return;
			last = where;
			drawInHand();
		};
		const schedule = () => {
			if (!disposed && !followFrame) followFrame = requestAnimationFrame(update);
		};
		const resize = new ResizeObserver(schedule);
		resize.observe(landing);
		if (landing.parentElement) {
			resize.observe(landing.parentElement);
			for (const child of landing.parentElement.children) resize.observe(child);
		}
		window.addEventListener('resize', schedule, { passive: true });
		window.addEventListener('scroll', schedule, { passive: true, capture: true });
		stopFollowing = () => {
			cancelAnimationFrame(followFrame);
			followFrame = 0;
			resize.disconnect();
			window.removeEventListener('resize', schedule);
			window.removeEventListener('scroll', schedule, true);
		};
		schedule();
	}

	// Shader e texture si preparano prima del decollo, in parallelo: il primo fotogramma del volo non blocca.
	const view = canvas.getBoundingClientRect();
	alignCamera(camera, view.width, view.height, EYE_HEIGHT);
	for (const material of book.materials) if (material.map) renderer.initTexture(material.map);
	await renderer.compileAsync(scene, camera);

	return {
		flyIn(shelf, landing, tilted) {
			const run = ++generation;
			const start = standing(shelf, tilted ? 1 : 0);
			// Il primo fotogramma coincide col libro sullo scaffale: se tarda, non si vede nessun salto.
			render(start);
			const out = lifted({ ...start, tilt: 1 });
			const end = inHand(landing.getBoundingClientRect(), proportion, spin.turn);
			return play([
				{ from: start, to: out, motion: gesture(thickness, LEAN_MS, easeInOutSine) },
				{ from: out, to: end, motion: gesture(thickness, SWEEP_MS, easeInOutCubic, metres(out, end)) }
			]).then(() => {
				if (!disposed && run === generation) follow(landing);
			});
		},
		flyBack(shelf, landing) {
			generation++;
			const end = standing(shelf, 0);
			const now = currentPose ?? inHand(landing.getBoundingClientRect(), proportion, spin.turn);
			const from = { ...now, yaw: shortest(now.yaw) };
			const out = lifted({ ...end, tilt: 1 });
			return play([
				{ from, to: out, motion: gesture(thickness, RETURN_MS, easeInOutCubic, metres(from, out)) },
				{ from: out, to: end, motion: pushIn(thickness) }
			]);
		},
		drag(dx, dy, ms) {
			stopSpinning();
			spin.drag(dx, dy, ms);
			drawInHand();
		},
		hold() {
			stopSpinning();
			spin.hold();
		},
		release() {
			if (place) coast();
		},
		reset() {
			stopSpinning();
			spin.reset();
			drawInHand();
		},
		dispose() {
			disposed = true;
			stopSpinning();
			generation++;
			stopFollowing?.();
			renderer.setAnimationLoop(null);
			finishPlay?.();
			book.dispose();
			kit.dispose();
			for (const light of lights) light.shadow.dispose();
			renderer.dispose();
		}
	};
}
