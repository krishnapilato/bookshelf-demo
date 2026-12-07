/** Opening book rig: cover and spine on two hinges, first pages as bending leaves. reading.ts decides the angles. */
import * as THREE from 'three';
import { Joint, Leaf, type Face, type Sheet } from './leaf.ts';
import { MODEL_DEPTH, MODEL_THICKNESS } from './measures.ts';
import { drawBlank, drawExLibris } from './page-print.ts';
import { COVER_OPEN, type Hinge, type Reading } from './reading.ts';

/** Model measurements from blender/book.py: board, overhang, and where the text block starts. */
const BOARD = 0.012;
const OVERHANG = 0.014;
const BLOCK_START = 0.034;
const HALF = MODEL_THICKNESS / 2;
const PAGE_PLANE = HALF - BOARD - 0.0019;
/** The spine pivots on its back edge, the cover on its front edge. */
const SPINE_HINGE = new THREE.Vector2(-HALF + BOARD / 2, -0.004);
const COVER_HINGE = new THREE.Vector2(HALF - BOARD, -0.02);
/** The spine lies back a little as the book opens. */
const SPINE_TURN = 0.4;
/** Leaf spacing that prevents z-fighting. */
const LEAF_LIFT = 0.00022;
/** How far the endpaper is pasted onto the inside of the cover. */
const JOINT_REACH = 0.052;
/** Hit boxes of the closed cover and body, in model space. */
const COVER_BOX = new THREE.Box3(new THREE.Vector3(0.054, 0, -0.702), new THREE.Vector3(0.074, 1, -0.01));
const BODY_BOX = new THREE.Box3(new THREE.Vector3(-0.074, 0, -0.702), new THREE.Vector3(0.056, 1, 0.018));

/** A rotating part: the pivot sits at the hinge and the mesh is offset back by the same amount. */
class HingedPart {
	readonly pivot = new THREE.Group();

	constructor(
		readonly part: THREE.Object3D,
		private readonly at: THREE.Vector2,
		private readonly from: THREE.Vector2
	) {
		this.pivot.add(part);
	}

	scale(across: number): void {
		this.part.scale.x = across;
		this.part.position.set(-this.at.x * across, 0, -this.at.y);
		this.pivot.position.set((this.at.x - this.from.x) * across, 0, this.at.y - this.from.y);
	}
}

function part(root: THREE.Group, name: string): THREE.Object3D {
	const found = root.getObjectByName(name);
	if (!found) throw new Error(`Book model is missing ${name}`);
	return found;
}

function blankPrint(anisotropy: number, mirrored = false): THREE.CanvasTexture {
	const texture = new THREE.CanvasTexture(drawBlank());
	texture.colorSpace = THREE.SRGBColorSpace;
	texture.anisotropy = anisotropy;
	// The back face is seen from behind, so its print is mirrored.
	if (mirrored) {
		texture.wrapS = THREE.RepeatWrapping;
		texture.repeat.x = -1;
	}
	return texture;
}

export class OpenBook {
	/** Per-book printed textures. */
	readonly textures;
	private readonly shared;
	private readonly body: THREE.Object3D;
	private readonly plate: HingedPart;
	private readonly front: HingedPart;
	private readonly block = new THREE.Group();
	private readonly leaves: Leaf[];
	private readonly under: Leaf;
	private readonly joint: Joint;
	private readonly still: Hinge = { angle: 0, speed: 0, bend: 0, curl: 0 };
	private readonly length = MODEL_DEPTH - OVERHANG - BLOCK_START - 0.009;

	constructor(
		private readonly root: THREE.Group,
		anisotropy: number,
		private readonly lining: THREE.MeshStandardMaterial
	) {
		this.body = part(root, 'BoundBook');
		this.plate = new HingedPart(part(root, 'SpinePlate'), SPINE_HINGE, new THREE.Vector2());
		this.front = new HingedPart(part(root, 'FrontCover'), COVER_HINGE, SPINE_HINGE);
		this.plate.pivot.add(this.front.pivot);
		this.textures = {
			endpaper: blankPrint(anisotropy),
			half: blankPrint(anisotropy),
			title: blankPrint(anisotropy),
			card: blankPrint(anisotropy, true)
		};
		const plate = blankPrint(anisotropy);
		plate.image = drawExLibris();
		this.shared = { blank: blankPrint(anisotropy), back: blankPrint(anisotropy, true), plate };
		const color = new THREE.Color(1, 1, 1);
		const face = (map: THREE.Texture): Face => ({ map, color });
		const back = face(this.shared.back);
		const guard = face(this.textures.endpaper);
		// The inside of the covers uses the first leaf's paper.
		lining.map = lining.emissiveMap = this.textures.endpaper;
		this.leaves = [
			new Leaf(guard, back),
			new Leaf(face(this.textures.half), back),
			new Leaf(face(this.textures.title), face(this.textures.card)),
			new Leaf(face(plate), back),
			new Leaf(face(this.shared.blank), back)
		];
		// Bottom-most sheet, carrying the page-edge lines on the block's face.
		this.under = new Leaf(face(this.shared.blank), back);
		this.joint = new Joint(guard);
		for (const leaf of [...this.leaves, this.under]) this.block.add(...leaf.meshes);
		root.add(this.plate.pivot, this.block, this.joint.mesh);
		this.tint(color);
		this.show(false);
	}

	get all(): THREE.Texture[] {
		return [...Object.values(this.textures), ...Object.values(this.shared)];
	}

	tint(color: THREE.Color): void {
		for (const sheet of [...this.leaves, this.under, this.joint]) sheet.tint(color);
		// Contact shading is baked into vertex colours, where 0.5 is full colour.
		this.lining.color.copy(color).multiplyScalar(2);
		this.lining.emissive.copy(color).multiplyScalar(0.26);
	}

	/** Hides the leaves while closed so they never z-fight with the endpaper. */
	show(visible: boolean): void {
		this.block.visible = this.joint.mesh.visible = visible;
	}

	place(reading: Reading, thickness: number, height: number): void {
		const across = thickness / height / MODEL_THICKNESS;
		const cover = reading.cover.angle;
		this.root.scale.setScalar(height);
		this.body.scale.x = across;
		this.plate.scale(across);
		this.front.scale(across);
		const opened = Math.min(1, cover / 2);
		const recline = SPINE_TURN * opened * opened * (3 - 2 * opened);
		this.plate.pivot.rotation.y = -recline;
		this.front.pivot.rotation.y = recline - cover;
		this.block.visible = cover > 0.01;
		this.joint.mesh.visible = cover > 0.2;
		if (this.block.visible) this.bendAll(reading, across);
	}

	private bendAll(reading: Reading, across: number): void {
		this.block.position.set(PAGE_PLANE * across, 0, -BLOCK_START);
		const cover = reading.cover.angle;
		const sheet: Sheet = {
			length: this.length,
			bottom: OVERHANG + 0.002,
			top: 1 - OVERHANG - 0.002,
			cover
		};
		const angles = [cover, ...reading.leaves.map(({ angle }) => angle), 0];
		for (const [index, leaf] of this.leaves.entries()) {
			const hinge = reading.leaves[index];
			if (!hinge) continue;
			const above = (angles[index] ?? 0) - hinge.angle;
			// Behind the last turned page sits the cover, barely more open, so no tight wedge shadow.
			const below = hinge.angle - (angles[index + 2] ?? 0);
			leaf.bend(hinge, sheet, (this.leaves.length - index) * LEAF_LIFT, above, below);
		}
		this.under.bend(this.still, sheet, LEAF_LIFT * 0.4, angles.at(-2) ?? COVER_OPEN, COVER_OPEN);
		if (!this.joint.mesh.visible) return;
		this.root.updateWorldMatrix(true, true);
		const inside = this.front.part.localToWorld(new THREE.Vector3(PAGE_PLANE - 0.006, 0, -JOINT_REACH));
		this.root.worldToLocal(inside);
		this.joint.span(inside, this.block.position, sheet.bottom, sheet.top);
	}

	/**
	 * Where a ray hits the closed book: the cover position relative to the spine, `null` for the rest of the book,
	 * `undefined` on a miss. Two boxes are much cheaper than per-triangle tests on every mouse move.
	 */
	touched(ray: THREE.Ray): number | null | undefined {
		this.root.updateWorldMatrix(true, true);
		const on = (object: THREE.Object3D, box: THREE.Box3): THREE.Vector3 | null =>
			ray.clone().applyMatrix4(object.matrixWorld.clone().invert()).intersectBox(box, new THREE.Vector3());
		const body = on(this.body, BODY_BOX);
		const cover = on(this.front.part, COVER_BOX);
		const far = (point: THREE.Vector3 | null, object: THREE.Object3D) =>
			point ? ray.origin.distanceToSquared(object.localToWorld(point.clone())) : Infinity;
		if (!body && !cover) return undefined;
		return cover && far(cover, this.front.part) <= far(body, this.body) ? cover.z : null;
	}
}
