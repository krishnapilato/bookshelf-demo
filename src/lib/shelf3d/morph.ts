/**
 * Tanti libri in 3D su tutta la finestra, ognuno con la sua posa: il palcoscenico del passaggio tra scaffale ed
 * elenco. Stesso modello, stesse luci e stessa camera dello scaffale: il primo e l'ultimo fotogramma combaciano.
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
	sizeBook,
	TILT,
	type Book3D
} from './book-model.ts';

/** Centro in pixel della finestra; `tilt` piega verso chi guarda (0–1), `roll` e `yaw` sono radianti. */
export interface MorphPose {
	x: number;
	y: number;
	z: number;
	thickness: number;
	height: number;
	tilt: number;
	roll: number;
	yaw: number;
}

export interface MorphStage {
	/** Il ripiano: a che altezza della finestra, e quanto le sue ombre si vedono (0–1). */
	floor: number;
	ground: number;
	eyeHeight: number;
}

export interface Morph {
	draw: (poses: (MorphPose | null)[], stage: MorphStage) => void;
	dispose: () => void;
}

interface Actor {
	book: Book3D;
	center: THREE.Group;
	hinge: THREE.Group;
}

function place({ book, center, hinge }: Actor, pose: MorphPose, width: number, height: number): void {
	center.position.set(pose.x - width / 2, height / 2 - pose.y, pose.z + LEAN * pose.height * pose.tilt);
	center.rotation.set(0, pose.yaw, pose.roll);
	hinge.position.y = -pose.height / 2;
	hinge.rotation.x = TILT * pose.tilt;
	sizeBook(book, pose.thickness, pose.height);
}

export async function createMorph(
	canvas: HTMLCanvasElement,
	modelUrl: string,
	items: readonly ShelfItem[]
): Promise<Morph> {
	const model = await loadBookModel(modelUrl);
	const renderer = createRenderer(canvas);
	const scene = new THREE.Scene();
	const camera = new THREE.PerspectiveCamera();
	const lights = addLights(scene);
	const kit = createBookKit(renderer, model);
	const shadows = createShadowRoom(scene);

	const actors = items.map((item): Actor => {
		const book = createBook(kit, item, false);
		const center = new THREE.Group();
		const hinge = new THREE.Group();
		hinge.add(book.root);
		center.add(hinge);
		scene.add(center);
		return { book, center, hinge };
	});

	let width = 0;
	let height = 0;

	function resize(): void {
		const view = canvas.getBoundingClientRect();
		if (view.width === width && view.height === height) return;
		width = view.width;
		height = view.height;
		renderer.setSize(width, height, false);
		fitShadows(lights, width, height);
	}

	// Trame e programmi pronti prima del primo fotogramma: la partenza non inciampa.
	resize();
	alignCamera(camera, width, height);
	for (const { book } of actors) {
		for (const material of book.materials) if (material.map) renderer.initTexture(material.map);
	}
	await renderer.compileAsync(scene, camera);

	return {
		draw(poses, stage) {
			resize();
			alignCamera(camera, width, height, stage.eyeHeight);
			for (const [index, actor] of actors.entries()) {
				const pose = poses[index];
				actor.center.visible = pose !== null && pose !== undefined;
				if (pose) place(actor, pose, width, height);
			}
			const floor = height / 2 - stage.floor;
			shadows.place(floor, width, height);
			shadows.setStrength(stage.ground);
			placeLights(lights, floor);
			renderer.render(scene, camera);
		},
		dispose() {
			for (const { book } of actors) book.dispose();
			kit.dispose();
			shadows.dispose();
			for (const light of lights) light.shadow.dispose();
			renderer.dispose();
		}
	};
}
