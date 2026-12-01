/**
 * Il libro da tenere in mano, uno solo che cambia veste: geometria, materiali e programmi restano, e per ogni libro si
 * ristampano soltanto dorso, copertina e prime pagine. La copertina prima del volo, le pagine quando è già in mano.
 */
import * as THREE from 'three';
import type { ShelfItem } from '#lib/catalog/shelf.ts';
import { addLights, alignCamera, fitShadows, LEAN, placeLights, TILT } from './book-model.ts';
import { idle, nextFrame } from './engine.ts';
import { OpenBook } from './open-book.ts';
import { MODEL_DEPTH } from './measures.ts';
import type { Pose } from './pose.ts';
import { drawCard, drawEndpaper, drawHalfTitle, drawTitlePage } from './page-print.ts';
import type { Reading } from './reading.ts';
import { Ribbon } from './ribbon.ts';
import { roomLight } from './room-light.ts';
import { cssColor, drawBoardGrain, drawCoverPrint, drawPageEdges, drawSpineLabel } from './spine-label.ts';
import { ageTint } from './wear.ts';

/** La copertina stampata, rispetto al disegno: su un telefono ne basta meno, e si carica prima. */
const coverScale = (): number => (Math.max(window.innerWidth, window.innerHeight) < 1000 ? 2.5 : 4);

/** La stanza si specchia anche sulla carta: presa così com'è, sarebbe accecante. */
const PAPER = new THREE.Color(0.93, 0.91, 0.86);

/** Quanta stanza si riflette in mano, e quanta luce diffusa le lascia il posto (book-model.ts: 1.6). */
const ROOM = 0.46;
const SKY = 1.6;
const SKY_LESS = 1.02;
/** Il taglio delle pagine, già chiaro, ne prende meno. */
const PAGES_LESS = 0.2;

/** Ciò che tutti i libri in mano hanno in comune. */
export interface HandKit {
	model: THREE.Group;
	renderer: THREE.WebGLRenderer;
	anisotropy: number;
	grain: THREE.Texture;
	leaves: THREE.Texture;
	edges: THREE.Texture;
	room: THREE.Texture;
}

export function createHandKit(renderer: THREE.WebGLRenderer, model: THREE.Group): HandKit {
	const anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
	const grain = new THREE.CanvasTexture(drawBoardGrain());
	grain.wrapS = grain.wrapT = THREE.RepeatWrapping;
	grain.repeat.set(3, 6);
	const edges = new THREE.CanvasTexture(drawPageEdges());
	edges.colorSpace = THREE.SRGBColorSpace;
	const leaves = new THREE.CanvasTexture(drawPageEdges());
	edges.anisotropy = leaves.anisotropy = anisotropy;
	return { model, renderer, anisotropy, grain, leaves, edges, room: roomLight(renderer) };
}

/** Una stampa che si può rifare: stessa texture, disegno nuovo. */
function printed(canvas: HTMLCanvasElement, anisotropy: number, flip = true): THREE.CanvasTexture {
	const texture = new THREE.CanvasTexture(canvas);
	texture.colorSpace = THREE.SRGBColorSpace;
	texture.anisotropy = anisotropy;
	texture.flipY = flip;
	return texture;
}

/** Il raso è rosso, o oro sui libri già rossi: si deve vedere. */
function ribbonColor(cover: THREE.Color): THREE.Color {
	const { h, s } = cover.getHSL({ h: 0, s: 0, l: 0 });
	const red = s > 0.3 && (h < 0.06 || h > 0.9);
	return new THREE.Color(red ? 0xd0a24a : 0xa3202c);
}

export class HandBook {
	readonly scene = new THREE.Scene();
	readonly camera = new THREE.PerspectiveCamera();
	readonly pages: OpenBook;
	/** Il libro che veste, e se le pagine sono già stampate. */
	item: ShelfItem | null = null;
	busy = false;
	private pagesReady = false;
	private dressing = 0;
	private dressed: Promise<void> = Promise.resolve();
	/** Chi stampava per la veste di prima, o pagine già stampate da altri, smette. */
	private readonly current = (run: number): boolean => run === this.dressing && !this.pagesReady;
	private readonly lights = addLights(this.scene);
	private readonly sky = this.scene.children.find((light) => light instanceof THREE.HemisphereLight);
	private readonly center = new THREE.Group();
	private readonly hinge = new THREE.Group();
	private readonly root: THREE.Group;
	private readonly ribbon = new Ribbon();
	private readonly paper = new THREE.Color();
	private readonly materials;
	private size = { width: 0, height: 0 };

	constructor(private readonly kit: HandKit) {
		const { grain, leaves, edges } = kit;
		// Cartone rivestito di carta plastificata opaca: duro, con un velo di riflesso. La carta dentro, nessuno.
		const board = () =>
			new THREE.MeshPhysicalMaterial({
				bumpMap: grain,
				bumpScale: 0.35,
				roughness: 0.62,
				vertexColors: true,
				clearcoat: 0.22,
				clearcoatRoughness: 0.48
			});
		this.materials = {
			Label: board(),
			CoverPrint: board(),
			Cover: board(),
			Endpaper: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }),
			// I fogli in rilievo si vedono solo da vicino.
			Pages: new THREE.MeshStandardMaterial({
				map: edges,
				bumpMap: leaves,
				bumpScale: 1.1,
				vertexColors: true,
				roughness: 1
			})
		};
		// Gli spigoli e le ombre di contatto sono nei vertici: 0.5 è il colore pieno, quindi il colore vale il doppio.
		// Una stampa c'è sempre, anche vuota: senza, il programma grafico sarebbe un altro e andrebbe rifatto in volo.
		for (const material of [this.materials.Label, this.materials.CoverPrint]) {
			material.map = printed(document.createElement('canvas'), kit.anisotropy, false);
			const relief = printed(document.createElement('canvas'), kit.anisotropy, false);
			relief.colorSpace = THREE.NoColorSpace;
			material.bumpMap = material.roughnessMap = material.metalnessMap = relief;
			material.roughness = material.metalness = 1;
			material.bumpScale = 2.6;
		}
		this.scene.environment = kit.room;
		this.materials.Label.color.setRGB(2, 2, 2);
		this.materials.CoverPrint.color.setRGB(2, 2, 2);
		const byName: Record<string, THREE.Material> = this.materials;
		this.root = kit.model.clone();
		this.root.traverse((node) => {
			if (!(node instanceof THREE.Mesh)) return;
			const mesh = node as THREE.Mesh;
			mesh.material = byName[(mesh.material as THREE.Material).name] ?? this.materials.Cover;
			mesh.castShadow = mesh.receiveShadow = true;
		});
		this.pages = new OpenBook(this.root, kit.anisotropy, this.materials.Endpaper);
		// I fogli sono sottili: senza questo margine si farebbero ombra da soli, a puntini.
		for (const light of this.lights) light.shadow.normalBias = 8;
		// Due perni: il centro per volare e ruotare, lo spigolo in basso per piegarsi come sullo scaffale.
		this.hinge.add(this.root);
		this.center.add(this.hinge);
		this.scene.add(this.center, this.ribbon.mesh);
	}

	/** Dorso e copertina, un pezzo per fotogramma: basta un attimo, quello tra il dito giù e il dito su. */
	dress(item: ShelfItem): Promise<void> {
		if (this.item?.book.id !== item.book.id) {
			this.item = item;
			this.dressed = this.print(item);
		}
		return this.dressed;
	}

	private async print(item: ShelfItem): Promise<void> {
		const run = ++this.dressing;
		this.pagesReady = false;
		const { book, spine } = item;
		const { Label, CoverPrint, Cover } = this.materials;
		Cover.color.set(cssColor(spine.background)).multiplyScalar(1.84);
		this.paper.copy(ageTint(book.year)).multiplyScalar(2);
		this.ribbon.dress(ribbonColor(Cover.color));
		const small = coverScale() < 4;
		for (const [texture, draw] of [
			[Label.map, () => drawSpineLabel(book, spine)],
			[CoverPrint.map, () => drawCoverPrint(book, spine, coverScale())],
			[Label.bumpMap, () => drawSpineLabel(book, spine, small ? 14 : 24, 'relief')],
			[CoverPrint.bumpMap, () => drawCoverPrint(book, spine, small ? 1.5 : 2.5, 'relief')]
		] as const) {
			if (texture) this.reprint(texture, draw());
			await nextFrame();
			if (run !== this.dressing) return;
		}
	}

	/** Una texture cambia misura solo se la si libera prima. */
	private reprint(texture: THREE.Texture, canvas: HTMLCanvasElement): void {
		const old = texture.image as HTMLCanvasElement;
		if (old.width !== canvas.width || old.height !== canvas.height) texture.dispose();
		texture.image = canvas;
		texture.needsUpdate = true;
		this.kit.renderer.initTexture(texture);
	}

	/** Le pagine, una per momento libero. `now`: subito tutte, perché qualcuno sta già aprendo. */
	async dressPages(now = false): Promise<void> {
		const { item } = this;
		if (!item || this.pagesReady) return;
		const run = this.dressing;
		const { book, spine } = item;
		const { textures } = this.pages;
		this.pages.tint(ageTint(book.year).multiply(PAPER));
		for (const [texture, draw] of [
			[textures.endpaper, () => drawEndpaper(spine)],
			[textures.half, () => drawHalfTitle(book)],
			[textures.title, () => drawTitlePage(book)],
			[textures.card, () => drawCard(book)]
		] as const) {
			if (!now) await idle();
			// Intanto qualcuno può averle stampate tutte, o il libro può aver cambiato veste.
			if (!this.current(run)) return;
			texture.image = draw();
			texture.needsUpdate = true;
			this.kit.renderer.initTexture(texture);
		}
		this.pagesReady = true;
	}

	place(pose: Pose, reading: Reading, width: number, height: number): void {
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
		this.pages.place(reading, pose.thickness, pose.height);
		placeLights(this.lights, this.center.position.y - pose.height / 2);
		// Sullo scaffale la luce è quella degli altri; in mano ci si specchia la stanza.
		const room = pose.held ** 2;
		this.scene.environmentIntensity = ROOM * room;
		this.materials.Pages.color.copy(this.paper).multiplyScalar(1 - PAGES_LESS * room);
		if (this.sky instanceof THREE.HemisphereLight) this.sky.intensity = SKY - SKY_LESS * room;
	}

	/** Il nastro dondola: vero finché non è fermo. */
	swing(ms: number, { height, held }: Pose): boolean {
		return this.ribbon.hang(this.root, height, held, ms);
	}

	/** Programmi e stampe comuni sulla scheda grafica, prima che servano. */
	async warm(): Promise<void> {
		for (const texture of [this.kit.grain, this.kit.leaves, this.kit.edges, ...this.pages.all]) {
			await idle();
			this.kit.renderer.initTexture(texture);
		}
		const { renderer } = this.kit;
		this.pages.show(true);
		this.ribbon.mesh.visible = true;
		await renderer.compileAsync(this.scene, this.camera);
		await idle();
		// I programmi delle ombre si preparano solo disegnando: un pixel basta, e il prossimo disegno lo copre.
		renderer.setViewport(0, 0, 1, 1);
		renderer.setScissor(0, 0, 1, 1);
		renderer.render(this.scene, this.camera);
		this.pages.show(false);
	}
}
