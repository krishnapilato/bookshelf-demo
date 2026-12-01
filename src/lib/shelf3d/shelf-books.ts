/**
 * Tutti i libri dello scaffale in un colpo solo: piatti, pagine e risguardi di ogni libro sono istanze della stessa
 * geometria, quindi quaranta libri costano quattro disegni. Solo il dorso stampato è di ognuno.
 */
import * as THREE from 'three';
import type { ShelfItem } from '#lib/catalog/shelf.ts';
import { LEAN, TILT } from './book-model.ts';
import type { Placement } from './engine.ts';
import { MODEL_THICKNESS } from './measures.ts';
import { cssColor, drawSpineLabel, SHELF_PX_PER_EM } from './spine-label.ts';
import { ageTint } from './wear.ts';

/** Quanti libri si possono vedere insieme: più di quelli che stanno su uno schermo 4K. */
export const CAPACITY = 200;
/** Oltre questo numero i dorsi non usati da più tempo lasciano la memoria della scheda grafica. */
const KEPT = 220;
/** Quanti millisecondi di un fotogramma si possono spendere a stampare dorsi: di più, l'animazione inciamperebbe. */
const PRINT_MS = 2;

interface Spine3D {
	mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
	cover: THREE.Color;
	pages: THREE.Color;
	printed: THREE.CanvasTexture | null;
	used: number;
}

/** Le parti che si ripetono, e di che colore le vuole ogni libro. */
type Part = 'Cover' | 'CoverPrint' | 'Endpaper' | 'Pages';
const PARTS: readonly Part[] = ['Cover', 'CoverPrint', 'Endpaper', 'Pages'];
const ENDPAPER = new THREE.Color(0xd7cfba).multiplyScalar(2);

/** La geometria di un materiale del modello, già nella posa dell'origine. */
function geometryOf(model: THREE.Group, name: string): THREE.BufferGeometry {
	model.updateMatrixWorld(true);
	let found: THREE.BufferGeometry | undefined;
	model.traverse((node) => {
		if (!(node instanceof THREE.Mesh)) return;
		const mesh = node as THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
		if (mesh.material.name === name) found ??= mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
	});
	if (!found) throw new Error(`Il modello dello scaffale non ha la parte ${name}`);
	return found;
}

export class ShelfBooks {
	private readonly parts: Record<Part, THREE.InstancedMesh>;
	private readonly label: THREE.BufferGeometry;
	private readonly blank: THREE.DataTexture;
	private readonly spines = new Map<string, Spine3D>();
	private clock = 0;
	/** Tre perni, uno dentro l'altro, per trasformare una posa in una matrice sola. */
	private readonly center = new THREE.Group();
	private readonly hinge = new THREE.Group();
	private readonly root = new THREE.Group();

	constructor(
		private readonly scene: THREE.Scene,
		private readonly renderer: THREE.WebGLRenderer,
		model: THREE.Group,
		pageEdges: THREE.Texture,
		private readonly anisotropy: number
	) {
		const part = (name: Part): THREE.InstancedMesh => {
			const material = new THREE.MeshStandardMaterial({
				map: name === 'Pages' ? pageEdges : null,
				roughness: name === 'Cover' || name === 'CoverPrint' ? 0.62 : 1,
				vertexColors: true
			});
			const mesh = new THREE.InstancedMesh(geometryOf(model, name), material, CAPACITY);
			mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY * 3).fill(1), 3);
			for (const attribute of [mesh.instanceMatrix, mesh.instanceColor])
				attribute.setUsage(THREE.DynamicDrawUsage);
			mesh.castShadow = mesh.receiveShadow = true;
			mesh.frustumCulled = false;
			mesh.count = 0;
			scene.add(mesh);
			return mesh;
		};
		this.parts = {
			Cover: part('Cover'),
			CoverPrint: part('CoverPrint'),
			Endpaper: part('Endpaper'),
			Pages: part('Pages')
		};
		this.label = geometryOf(model, 'Label');
		// Un dorso non ancora stampato è liscio, del suo colore: stesso programma di quelli stampati.
		this.blank = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
		this.blank.needsUpdate = true;
		this.center.add(this.hinge);
		this.hinge.add(this.root);
	}

	private spine(item: ShelfItem): Spine3D {
		const known = this.spines.get(item.book.id);
		if (known) return known;
		const cover = new THREE.Color(cssColor(item.spine.background));
		const material = new THREE.MeshStandardMaterial({
			map: this.blank,
			color: cover.clone().multiplyScalar(2),
			roughness: 0.62,
			vertexColors: true
		});
		const mesh = new THREE.Mesh(this.label, material);
		mesh.receiveShadow = true;
		mesh.frustumCulled = false;
		mesh.matrixAutoUpdate = false;
		mesh.visible = false;
		this.scene.add(mesh);
		const spine: Spine3D = {
			mesh,
			cover,
			pages: ageTint(item.book.year).multiplyScalar(2),
			printed: null,
			used: this.clock
		};
		this.spines.set(item.book.id, spine);
		return spine;
	}

	private print(spine: Spine3D, { book, spine: design }: ShelfItem): void {
		const texture = new THREE.CanvasTexture(drawSpineLabel(book, design, SHELF_PX_PER_EM));
		texture.colorSpace = THREE.SRGBColorSpace;
		texture.flipY = false;
		texture.anisotropy = this.anisotropy;
		this.renderer.initTexture(texture);
		spine.printed = texture;
		spine.mesh.material.map = texture;
		spine.mesh.material.color.setRGB(2, 2, 2);
	}

	/** Stampa i dorsi che mancano, finché c'è tempo. Vero se ne restano. */
	printSome(items: readonly ShelfItem[]): boolean {
		const until = performance.now() + PRINT_MS;
		for (const item of items) {
			const spine = this.spine(item);
			if (spine.printed) continue;
			if (performance.now() > until) return true;
			this.print(spine, item);
		}
		return false;
	}

	/** Mette ogni libro al suo posto. Vero se qualche dorso è ancora da stampare. */
	place(placements: readonly Placement[], width: number, height: number): boolean {
		this.clock++;
		for (const { mesh } of this.spines.values()) mesh.visible = false;
		const shown = placements.slice(0, CAPACITY);
		for (const [index, { item, pose }] of shown.entries()) {
			const spine = this.spine(item);
			spine.used = this.clock;
			this.center.position.set(
				pose.x - width / 2,
				height / 2 - pose.y,
				pose.z + LEAN * pose.height * pose.tilt
			);
			this.center.rotation.set(0, pose.yaw, pose.roll);
			this.hinge.position.y = -pose.height / 2;
			this.hinge.rotation.x = TILT * pose.tilt;
			this.root.scale.set(pose.thickness / MODEL_THICKNESS, pose.height, pose.height);
			this.center.updateMatrixWorld(true);
			const matrix = this.root.matrixWorld;
			for (const part of PARTS) this.parts[part].setMatrixAt(index, matrix);
			this.paint(index, spine);
			spine.mesh.matrix.copy(matrix);
			spine.mesh.matrixWorldNeedsUpdate = true;
			spine.mesh.visible = true;
		}
		for (const part of PARTS) {
			const mesh = this.parts[part];
			mesh.count = shown.length;
			mesh.instanceMatrix.needsUpdate = true;
			if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
		}
		this.forgetOldest();
		return this.printSome(shown.map(({ item }) => item));
	}

	private paint(index: number, { cover, pages }: Spine3D): void {
		const [plain, print] = [COLOR.copy(cover).multiplyScalar(1.84), SECOND.copy(cover).multiplyScalar(2)];
		this.parts.Cover.setColorAt(index, plain);
		this.parts.CoverPrint.setColorAt(index, print);
		this.parts.Endpaper.setColorAt(index, ENDPAPER);
		this.parts.Pages.setColorAt(index, pages);
	}

	private forgetOldest(): void {
		if (this.spines.size <= KEPT) return;
		const oldest = [...this.spines].toSorted(([, a], [, b]) => a.used - b.used);
		for (const [id, { mesh, printed, used }] of oldest.slice(0, this.spines.size - KEPT)) {
			if (used === this.clock) return;
			this.scene.remove(mesh);
			mesh.material.dispose();
			printed?.dispose();
			this.spines.delete(id);
		}
	}
}

/** Due colori riusati: in un fotogramma ce ne vorrebbero ottanta nuovi. */
const COLOR = new THREE.Color();
const SECOND = new THREE.Color();
