/**
 * Il motore 3D, uno solo per tutta la visita: un contesto WebGL che disegna fuori schermo e copia l'immagine su più
 * superfici (lo scaffale, il palcoscenico del volo, il libro in mano). Modelli, programmi e dorsi stampati si
 * condividono: passare da una superficie all'altra non ricrea nulla, quindi non fa aspettare.
 */
import * as THREE from 'three';
import type { ShelfItem } from '#lib/catalog/shelf.ts';
import {
	addLights,
	alignCamera,
	createBook,
	createBookKit,
	createRenderer,
	createShadowRoom,
	fitShadows,
	LEAN,
	loadBookModel,
	placeLights,
	setOpacity,
	sizeBook,
	TILT,
	type Book3D,
	type BookKit
} from './book-model.ts';

/** Dove e come sta un libro: centro in pixel della superficie, `tilt` verso chi guarda (0–1), angoli in radianti. */
export interface BookPose {
	x: number;
	y: number;
	z: number;
	thickness: number;
	height: number;
	tilt: number;
	roll: number;
	yaw: number;
}

export interface Placement {
	item: ShelfItem;
	pose: BookPose;
	opacity?: number;
}

/** Il ripiano: a che altezza della superficie, e quanto le sue ombre si vedono (0–1). */
export interface Stage {
	floor: number;
	ground: number;
	eyeHeight?: number;
}

interface Actor {
	book: Book3D;
	center: THREE.Group;
	hinge: THREE.Group;
	used: number;
}

/** Oltre questo numero i libri non usati da più tempo lasciano la memoria della scheda grafica. */
const KEPT = 170;

export interface Engine {
	renderer: THREE.WebGLRenderer;
	/** Disegna i libri nelle loro pose e copia l'immagine sulla superficie. */
	drawBooks: (surface: HTMLCanvasElement, placements: readonly Placement[], stage: Stage) => void;
	/** Disegna una scena qualsiasi (il libro in mano) e copia l'immagine sulla superficie. */
	drawScene: (surface: HTMLCanvasElement, scene: THREE.Scene, camera: THREE.PerspectiveCamera) => void;
	/** Stampa i dorsi e li porta sulla scheda grafica prima che servano. */
	warm: (items: readonly ShelfItem[]) => Promise<void>;
}

function place({ book, center, hinge }: Actor, pose: BookPose, width: number, height: number): void {
	center.position.set(pose.x - width / 2, height / 2 - pose.y, pose.z + LEAN * pose.height * pose.tilt);
	center.rotation.set(0, pose.yaw, pose.roll);
	hinge.position.y = -pose.height / 2;
	hinge.rotation.x = TILT * pose.tilt;
	sizeBook(book, pose.thickness, pose.height);
}

class SharedEngine implements Engine {
	readonly renderer: THREE.WebGLRenderer;
	private readonly source: HTMLCanvasElement;
	private readonly scene = new THREE.Scene();
	private readonly camera = new THREE.PerspectiveCamera();
	private readonly lights: THREE.DirectionalLight[];
	private readonly shadows;
	private readonly kit: BookKit;
	private readonly actors = new Map<string, Actor>();
	private clock = 0;
	private compiled: Promise<unknown> | null = null;
	private buffer = { width: 0, height: 0 };

	constructor(model: THREE.Group) {
		this.source = document.createElement('canvas');
		this.renderer = createRenderer(this.source);
		this.renderer.setScissorTest(true);
		this.lights = addLights(this.scene);
		this.shadows = createShadowRoom(this.scene);
		this.kit = createBookKit(this.renderer, model);
	}

	private actor(item: ShelfItem): Actor {
		const known = this.actors.get(item.book.id);
		if (known) return known;
		const book = createBook(this.kit, item, false);
		const center = new THREE.Group();
		const hinge = new THREE.Group();
		hinge.add(book.root);
		center.add(hinge);
		center.visible = false;
		this.scene.add(center);
		const actor = { book, center, hinge, used: this.clock };
		this.actors.set(item.book.id, actor);
		return actor;
	}

	private forgetOldest(): void {
		if (this.actors.size <= KEPT) return;
		const oldest = [...this.actors].toSorted(([, a], [, b]) => a.used - b.used);
		for (const [id, actor] of oldest.slice(0, this.actors.size - KEPT)) {
			if (actor.used === this.clock) return;
			this.scene.remove(actor.center);
			actor.book.dispose();
			this.actors.delete(id);
		}
	}

	async warm(items: readonly ShelfItem[]): Promise<void> {
		for (const item of items) {
			for (const { map } of this.actor(item).book.materials) if (map) this.renderer.initTexture(map);
		}
		if (items.length === 0) return;
		this.compiled ??= this.renderer.compileAsync(this.scene, this.camera);
		await this.compiled;
	}

	/** Il disegno cresce fin dove serve e non si restringe mai: riallocarlo a ogni cambio di superficie costerebbe. */
	private fit(width: number, height: number): void {
		if (width > this.buffer.width || height > this.buffer.height) {
			this.buffer = {
				width: Math.max(width, this.buffer.width),
				height: Math.max(height, this.buffer.height)
			};
			this.renderer.setSize(this.buffer.width, this.buffer.height, false);
		}
		this.renderer.setViewport(0, 0, width, height);
		this.renderer.setScissor(0, 0, width, height);
	}

	drawScene(surface: HTMLCanvasElement, scene: THREE.Scene, camera: THREE.PerspectiveCamera): void {
		const { clientWidth: width, clientHeight: height } = surface;
		const ctx = surface.getContext('2d');
		if (!ctx || width === 0 || height === 0) return;
		this.fit(width, height);
		this.renderer.render(scene, camera);
		const ratio = this.renderer.getPixelRatio();
		const across = Math.floor(width * ratio);
		const down = Math.floor(height * ratio);
		if (surface.width !== across) surface.width = across;
		if (surface.height !== down) surface.height = down;
		ctx.globalCompositeOperation = 'copy';
		ctx.drawImage(this.source, 0, this.source.height - down, across, down, 0, 0, across, down);
	}

	drawBooks(surface: HTMLCanvasElement, placements: readonly Placement[], stage: Stage): void {
		const { clientWidth: width, clientHeight: height } = surface;
		this.clock++;
		for (const { center } of this.actors.values()) center.visible = false;
		for (const { item, pose, opacity = 1 } of placements) {
			const actor = this.actor(item);
			actor.used = this.clock;
			actor.center.visible = true;
			place(actor, pose, width, height);
			setOpacity(actor.book, opacity);
		}
		this.forgetOldest();
		alignCamera(this.camera, width, height, stage.eyeHeight);
		fitShadows(this.lights, width, height);
		const floor = height / 2 - stage.floor;
		this.shadows.place(floor, width, height);
		this.shadows.setStrength(stage.ground);
		placeLights(this.lights, floor);
		this.drawScene(surface, this.scene, this.camera);
	}
}

let engine: Promise<Engine> | null = null;

/** Il motore: si accende alla prima richiesta e resta acceso. Se non si accende, la richiesta dopo riprova. */
export function getEngine(modelUrl: string): Promise<Engine> {
	engine ??= loadBookModel(modelUrl).then((model) => new SharedEngine(model));
	engine.catch(() => {
		engine = null;
	});
	return engine;
}

/** Quanti dorsi si stampano in un momento libero: pochi, perché la pagina resti sempre pronta. */
const SLICE = 3;

/** Prepara i libri nei momenti liberi, pochi alla volta. Chi parte prima che sia finito prepara da sé quelli che mancano. */
export function warmWhenIdle(modelUrl: string, items: readonly ShelfItem[]): () => void {
	let stopped = false;
	const idle = (work: () => void) => {
		// Safari non ha requestIdleCallback: un attimo di attesa basta.
		if ('requestIdleCallback' in window) requestIdleCallback(work, { timeout: 1500 });
		else setTimeout(work, 60);
	};
	const next = (ready: Engine, from: number) => {
		if (stopped || from >= items.length) return;
		idle(() => {
			if (stopped) return;
			void ready.warm(items.slice(from, from + SLICE));
			next(ready, from + SLICE);
		});
	};
	idle(() => {
		if (stopped) return;
		getEngine(modelUrl).then(
			(ready) => {
				next(ready, 0);
			},
			() => undefined
		);
	});
	return () => {
		stopped = true;
	};
}
