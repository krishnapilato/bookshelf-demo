/** Il libro 3D e ciò che serve a disegnarlo: lo usano sia lo scaffale sia il volo nella scheda. */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { ShelfItem } from '#lib/catalog/shelf.ts';
import { cssColor, drawBoardGrain, drawCoverPrint, drawPageEdges, drawSpineLabel } from './spine-label.ts';
import { GROUND_SHADOW, MODEL_THICKNESS, SHELF_DEPTH, WALL_GAP, WALL_SHADOW } from './measures.ts';
import { ageTint } from './wear.ts';

export const TILT = THREE.MathUtils.degToRad(20);
export const LEAN = 0.04;
/** Distanza e altezza dell'osservatore, in pixel: più è vicino, più la prospettiva è forte. */
const VIEW_DISTANCE = 1800;
export const VIEW_HEIGHT = 360;

const RIBBON_SHAPE = new THREE.Shape([
	new THREE.Vector2(-0.5, 1),
	new THREE.Vector2(0.5, 1),
	new THREE.Vector2(0.5, 0),
	new THREE.Vector2(0, 0.2),
	new THREE.Vector2(-0.5, 0)
]);

const models = new Map<string, Promise<THREE.Group>>();

/** Il modello si scarica una volta sola e resta in memoria per tutta la visita. */
export function loadBookModel(url: string): Promise<THREE.Group> {
	const known = models.get(url);
	if (known) return known;
	const model = document.fonts
		.load(`600 40px "Roboto Flex Variable"`)
		.then(() => new GLTFLoader().loadAsync(url))
		.then((gltf) => gltf.scene);
	models.set(url, model);
	model.catch(() => {
		models.delete(url);
	});
	return model;
}

export interface Book3D {
	root: THREE.Group;
	meshes: THREE.Mesh[];
	ribbon: THREE.Mesh | null;
	materials: THREE.MeshStandardMaterial[];
	dispose: () => void;
}

export interface BookKit {
	model: THREE.Group;
	pageEdges: THREE.Texture;
	/** La grana del cartoncino che riveste i piatti. */
	grain: THREE.Texture;
	/** I fogli, uno per uno, in rilievo. */
	leaves: THREE.Texture;
	ribbon: THREE.ShapeGeometry;
	anisotropy: number;
	dispose: () => void;
}

export function createBookKit(renderer: THREE.WebGLRenderer, bookModel: THREE.Group): BookKit {
	const pageEdges = new THREE.CanvasTexture(drawPageEdges());
	pageEdges.colorSpace = THREE.SRGBColorSpace;
	const leaves = new THREE.CanvasTexture(drawPageEdges());
	const grain = new THREE.CanvasTexture(drawBoardGrain());
	grain.wrapS = grain.wrapT = THREE.RepeatWrapping;
	grain.repeat.set(3, 6);
	pageEdges.anisotropy = leaves.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
	return {
		model: bookModel,
		pageEdges,
		grain,
		leaves,
		ribbon: new THREE.ShapeGeometry(RIBBON_SHAPE),
		anisotropy: Math.min(4, renderer.capabilities.getMaxAnisotropy()),
		dispose() {
			pageEdges.dispose();
			grain.dispose();
			leaves.dispose();
			this.ribbon.dispose();
		}
	};
}

/** Un libro con la sua etichetta, i suoi colori e, se è in prestito, il nastrino. */
export function createBook(kit: BookKit, { book, spine }: ShelfItem, printCovers = true): Book3D {
	const label = new THREE.CanvasTexture(drawSpineLabel(book, spine));
	label.colorSpace = THREE.SRGBColorSpace;
	label.flipY = false;
	label.anisotropy = kit.anisotropy;
	// Sullo scaffale i piatti sono coperti dai vicini: l'atlas si alloca solo per il libro estratto.
	const coverPrint = printCovers ? new THREE.CanvasTexture(drawCoverPrint(book, spine)) : null;
	if (coverPrint) {
		coverPrint.colorSpace = THREE.SRGBColorSpace;
		coverPrint.flipY = false;
		coverPrint.anisotropy = kit.anisotropy;
	}
	// Cartone rivestito di carta plastificata opaca: duro, con un velo di riflesso. La carta dentro, nessuno.
	const surface = {
		...(printCovers ? { bumpMap: kit.grain, bumpScale: 0.35 } : {}),
		roughness: 0.62,
		vertexColors: true
	};
	// Il velo di riflesso si vede da vicino e costa a ogni pixel: ce l'ha solo il libro estratto, non i trenta in fila.
	const board = (options: THREE.MeshStandardMaterialParameters) =>
		printCovers
			? new THREE.MeshPhysicalMaterial({ ...surface, ...options, clearcoat: 0.22, clearcoatRoughness: 0.48 })
			: new THREE.MeshStandardMaterial({ ...surface, ...options });
	const paper = { vertexColors: true, roughness: 1 };
	const tint = ageTint(book.year);
	const cover = new THREE.Color(cssColor(spine.background));
	const materials = {
		// Gli spigoli e le ombre di contatto sono nei vertici: 0.5 è il colore pieno, quindi il colore vale il doppio.
		Label: board({ map: label, color: new THREE.Color(2, 2, 2) }),
		CoverPrint: board({
			map: coverPrint,
			color: (coverPrint ? new THREE.Color(1, 1, 1) : cover.clone()).multiplyScalar(2)
		}),
		Cover: board({
			color: cover.clone().multiplyScalar(1.84)
		}),
		Endpaper: new THREE.MeshStandardMaterial({
			color: new THREE.Color(0xd7cfba).multiplyScalar(2),
			...paper
		}),
		Pages: new THREE.MeshStandardMaterial({
			map: kit.pageEdges,
			// I fogli in rilievo si vedono solo da vicino.
			...(printCovers ? { bumpMap: kit.leaves, bumpScale: 1.1 } : {}),
			color: tint.multiplyScalar(2),
			...paper
		})
	};
	materials.Endpaper.userData['lining'] = true;
	const byName: Record<string, THREE.MeshStandardMaterial> = materials;
	const root = kit.model.clone();
	const meshes: THREE.Mesh[] = [];
	root.traverse((node) => {
		if (!(node instanceof THREE.Mesh)) return;
		const mesh = node as THREE.Mesh;
		mesh.material = byName[(mesh.material as THREE.Material).name] ?? materials.Cover;
		mesh.castShadow = true;
		mesh.receiveShadow = true;
		meshes.push(mesh);
	});

	const all = Object.values(materials);
	let ribbon: THREE.Mesh | null = null;
	if (book.dueBack !== null) {
		const ribbonMaterial = new THREE.MeshStandardMaterial({
			color: new THREE.Color(cssColor(spine.ribbon)),
			roughness: 0.6,
			side: THREE.DoubleSide
		});
		ribbon = new THREE.Mesh(kit.ribbon, ribbonMaterial);
		ribbon.castShadow = true;
		root.add(ribbon);
		meshes.push(ribbon);
		all.push(ribbonMaterial);
	}

	return {
		root,
		meshes,
		ribbon,
		materials: all,
		dispose() {
			for (const material of all) material.dispose();
			label.dispose();
			coverPrint?.dispose();
		}
	};
}

/** Dà al libro le misure in pixel: spessore del dorso e altezza (la profondità segue l'altezza). */
export function sizeBook(book: Book3D, thickness: number, height: number): void {
	const across = thickness / MODEL_THICKNESS;
	book.root.scale.set(across, height, height);
	if (book.ribbon) {
		const em = 1 / 30;
		book.ribbon.scale.set((1.1 * em * height) / across, 3.4 * em, 1);
		book.ribbon.position.set(0, 1 + 1.5 * em - 3.4 * em, 1 / height);
	}
}

export function setOpacity(book: Book3D, opacity: number): void {
	for (const material of book.materials) {
		if (material.opacity === opacity) continue;
		const transparent = opacity < 1;
		material.opacity = opacity;
		if (material.transparent !== transparent) {
			material.transparent = transparent;
			material.needsUpdate = true;
		}
	}
	for (const mesh of book.meshes) mesh.castShadow = opacity > 0.5;
}

export function addLights(scene: THREE.Scene): THREE.DirectionalLight[] {
	// Luce del giorno neutra, come lo sfondo azzurrino dell'interfaccia: niente legno caldo che tinge i colori.
	scene.add(new THREE.HemisphereLight(0xffffff, 0xc9ced6, 1.6));
	const key = new THREE.DirectionalLight(0xfffcf7, 1.6);
	// Quasi di fronte e dall'alto: l'ombra cade corta, dietro e sotto i libri, mai come un blocco di lato.
	key.position.set(-200, 1100, 1400);
	const top = new THREE.DirectionalLight(0xffffff, 0.8);
	top.position.set(300, 1500, -500);
	// Una sola mappa ombre: il riempimento superiore non ridisegna tutti i libri.
	for (const light of [key]) {
		light.castShadow = true;
		const resolution = window.innerWidth < 900 ? 1024 : 2048;
		light.shadow.mapSize.set(resolution, resolution);
		light.shadow.radius = 6;
		light.shadow.bias = -0.0004;
		light.shadow.camera.near = 10;
		light.shadow.camera.far = 6000;
		scene.add(light, light.target);
	}
	scene.add(top, top.target);
	return [key, top];
}

/** Illuminazione relativa alla base: stesso aspetto nel canvas dello scaffale e del volo. */
export function placeLights(lights: THREE.DirectionalLight[], floor: number): void {
	for (const [index, light] of lights.entries()) {
		light.position.y = floor + (index === 0 ? 1100 : 1500);
		light.target.position.set(0, floor, -100);
	}
}

export function fitShadows(lights: THREE.DirectionalLight[], width: number, height: number): void {
	for (const light of lights) {
		if (!light.castShadow) continue;
		const box = light.shadow.camera;
		box.left = -width;
		box.right = width;
		box.top = height * 1.5;
		box.bottom = -height * 1.5;
		box.updateProjectionMatrix();
	}
}

export function matchingEyeHeight(
	source: Pick<DOMRect, 'top' | 'height'>,
	target: Pick<DOMRect, 'top' | 'height'>
): number {
	return VIEW_HEIGHT + target.top + target.height / 2 - (source.top + source.height / 2);
}

function shadowCatcher(opacity: number): THREE.Mesh {
	const mesh = new THREE.Mesh(
		new THREE.PlaneGeometry(1, 1),
		new THREE.ShadowMaterial({ color: 0x1c2733, opacity })
	);
	mesh.receiveShadow = true;
	return mesh;
}

/** Dove cadono le ombre dei libri: la mensola sotto e la parete dietro. Trasparente, il resto è della pagina. */
export interface ShadowRoom {
	/** `floor` è la base dei libri; larghezza e altezza sono quelle della vista. */
	place: (floor: number, width: number, height: number) => void;
	/** 0 nessuna ombra, 1 quella dello scaffale. */
	setStrength: (strength: number) => void;
	dispose: () => void;
}

export function createShadowRoom(scene: THREE.Scene): ShadowRoom {
	const ground = shadowCatcher(GROUND_SHADOW);
	ground.rotation.x = -Math.PI / 2;
	const wall = shadowCatcher(WALL_SHADOW);
	scene.add(ground, wall);
	return {
		place(floor, width, height) {
			// Solo il piano della mensola riceve ombra: davanti ai libri non c'è niente su cui cadere.
			ground.scale.set(width * 3, SHELF_DEPTH, 1);
			ground.position.set(0, floor, -SHELF_DEPTH / 2);
			// La parete subito dietro i dorsi: l'ombra resta un alone stretto, non si allunga di lato.
			// Alta tre volte la vista e appoggiata sulla mensola: sotto il bordo non riceve ombre.
			wall.scale.set(width * 3, height * 3, 1);
			wall.position.set(0, floor + height * 1.5, -WALL_GAP);
		},
		setStrength(strength) {
			ground.visible = wall.visible = strength > 0;
			(ground.material as THREE.Material).opacity = GROUND_SHADOW * strength;
			(wall.material as THREE.Material).opacity = WALL_SHADOW * strength;
		},
		dispose() {
			for (const mesh of [ground, wall]) {
				mesh.geometry.dispose();
				(mesh.material as THREE.Material).dispose();
			}
		}
	};
}

export function createRenderer(canvas: HTMLCanvasElement): THREE.WebGLRenderer {
	const renderer = new THREE.WebGLRenderer({
		canvas,
		alpha: true,
		antialias: true,
		powerPreference: 'low-power'
	});
	renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
	renderer.shadowMap.enabled = true;
	renderer.shadowMap.type = THREE.PCFShadowMap;
	return renderer;
}

/**
 * Camera con l'obiettivo decentrato: l'osservatore sta un po' più in alto, ma sul piano z=0
 * un'unità resta un pixel della pagina, così i libri 3D cadono esattamente sui loro bottoni.
 */
export function alignCamera(
	camera: THREE.PerspectiveCamera,
	width: number,
	height: number,
	eyeHeight = VIEW_HEIGHT
): void {
	const fullHeight = height + 2 * eyeHeight;
	camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(fullHeight / 2 / VIEW_DISTANCE));
	camera.aspect = width / fullHeight;
	camera.position.set(0, eyeHeight, VIEW_DISTANCE);
	camera.setViewOffset(width, fullHeight, 0, 2 * eyeHeight, width, height);
	camera.near = 10;
	camera.far = VIEW_DISTANCE * 4;
	camera.updateProjectionMatrix();
}
