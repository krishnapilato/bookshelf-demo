/**
 * Il libro in mano che si apre: copertina e dorso su due cardini, e le prime pagine come fogli veri, che si curvano.
 * Quanto è aperto lo decide reading.ts; qui si mettono i pezzi al loro posto.
 */
import * as THREE from 'three';
import type { ShelfItem } from '#lib/catalog/shelf.ts';
import type { Book3D } from './book-model.ts';
import { MODEL_DEPTH, MODEL_THICKNESS } from './measures.ts';
import { Joint, Leaf, type Face, type Sheet } from './leaf.ts';
import {
	drawBlank,
	drawCard,
	drawEndpaper,
	drawExLibris,
	drawHalfTitle,
	drawTitlePage
} from './page-print.ts';
import { COVER_OPEN, type Hinge, type Reading } from './reading.ts';
import { ageTint } from './wear.ts';

/** Le misure del modello (blender/book.py): cartone, sporgenza, e dove nasce il blocco delle pagine. */
const BOARD = 0.012;
const OVERHANG = 0.014;
const BLOCK_START = 0.034;
const HALF = MODEL_THICKNESS / 2;
/** Il piano della prima pagina. */
const PAGE_PLANE = HALF - BOARD - 0.0019;
/** Il dorso gira sul suo spigolo dietro, la copertina su quello davanti. */
const SPINE_HINGE = new THREE.Vector2(-HALF + BOARD / 2, -0.004);
const COVER_HINGE = new THREE.Vector2(HALF - BOARD, -0.02);
/** Aprendo, il dorso si corica un poco: la copertina scende accanto alle pagine. */
const SPINE_TURN = 0.4;
/** Lo spessore di un foglio, per non farli sfarfallare uno dentro l'altro. */
const LEAF_LIFT = 0.00022;

export interface OpenBook {
	/** I pezzi da colpire col dito: la copertina. */
	cover: THREE.Object3D;
	place: (reading: Reading, thickness: number, height: number) => void;
	dispose: () => void;
}

/** Fin dove la carta da guardia è incollata all'interno della copertina. */
const JOINT_REACH = 0.052;

/** L'interno delle copertine veste la stessa carta del primo foglio. */
function lineCovers({ materials }: Book3D, { map, color }: Face): void {
	const lining = materials.find(({ userData }) => userData['lining'] === true);
	if (!lining) return;
	lining.map = map;
	// Le ombre di contatto del modello stanno nei vertici, dove 0.5 è il colore pieno.
	lining.color.copy(color).multiplyScalar(2);
	lining.emissive.copy(color).multiplyScalar(0.26);
	lining.emissiveMap = map;
	lining.needsUpdate = true;
}

function printed(canvas: HTMLCanvasElement, anisotropy: number): THREE.CanvasTexture {
	const texture = new THREE.CanvasTexture(canvas);
	texture.colorSpace = THREE.SRGBColorSpace;
	texture.anisotropy = anisotropy;
	return texture;
}

/** Uno dei pezzi che girano: il perno al suo posto, il pezzo spostato indietro di altrettanto. */
function onHinge(part: THREE.Object3D, at: THREE.Vector2, from: THREE.Vector2): THREE.Group {
	const pivot = new THREE.Group();
	pivot.userData['offset'] = [at.x - from.x, at.y - from.y];
	part.userData['origin'] = [at.x, at.y];
	pivot.add(part);
	return pivot;
}

function scalePart(part: THREE.Object3D, across: number): void {
	const [x = 0, z = 0] = part.userData['origin'] as number[];
	part.scale.x = across;
	part.position.set(-x * across, 0, -z);
}

function scalePivot(pivot: THREE.Group, across: number): void {
	const [x = 0, z = 0] = pivot.userData['offset'] as number[];
	pivot.position.set(x * across, 0, z);
}

export function createOpenBook(model: Book3D, { book, spine }: ShelfItem, anisotropy: number): OpenBook {
	const body = model.root.getObjectByName('BoundBook');
	const front = model.root.getObjectByName('FrontCover');
	const plate = model.root.getObjectByName('SpinePlate');
	if (!body || !front || !plate) throw new Error('Il modello non si apre: mancano copertina o dorso');

	const spinePivot = onHinge(plate, SPINE_HINGE, new THREE.Vector2());
	const coverPivot = onHinge(front, COVER_HINGE, SPINE_HINGE);
	spinePivot.add(coverPivot);
	model.root.add(spinePivot);

	// La luce è quella dello scaffale, pensata per le tele: la carta ne prende un poco di più, o sembrerebbe grigia.
	const tint = ageTint(book.year).multiply(new THREE.Color(1.1, 1.08, 1.03));
	const textures = {
		blank: printed(drawBlank(), anisotropy),
		blankBack: printed(drawBlank(), anisotropy),
		endpaper: printed(drawEndpaper(spine), anisotropy),
		half: printed(drawHalfTitle(book), anisotropy),
		title: printed(drawTitlePage(book), anisotropy),
		card: printed(drawCard(book), anisotropy),
		plate: printed(drawExLibris(), anisotropy)
	};
	// Il retro si legge da dietro: la stampa si specchia.
	for (const verso of [textures.card, textures.blankBack]) {
		verso.wrapS = THREE.RepeatWrapping;
		verso.repeat.x = -1;
	}
	const face = (map: THREE.Texture): Face => ({ map, color: tint });
	const back = face(textures.blankBack);
	const guard = face(textures.endpaper);
	lineCovers(model, guard);
	const block = new THREE.Group();
	model.root.add(block);
	const leaves = [
		new Leaf(guard, back),
		new Leaf(face(textures.half), back),
		new Leaf(face(textures.title), face(textures.card)),
		new Leaf(face(textures.plate), back),
		new Leaf(face(textures.blank), back)
	];
	// Il foglio sotto tutti gli altri: il blocco delle pagine ha sul piatto le righe del taglio.
	const under = new Leaf(face(textures.blank), back);
	for (const leaf of [...leaves, under]) block.add(...leaf.meshes);
	const joint = new Joint(guard);
	model.root.add(joint.mesh);
	const still: Hinge = { angle: 0, speed: 0, bend: 0 };
	const length = MODEL_DEPTH - OVERHANG - BLOCK_START - 0.009;

	return {
		cover: front,
		place(reading, thickness, height) {
			const across = thickness / height / MODEL_THICKNESS;
			model.root.scale.setScalar(height);
			body.scale.x = across;
			for (const part of [plate, front]) scalePart(part, across);
			for (const pivot of [spinePivot, coverPivot]) scalePivot(pivot, across);
			const opened = Math.min(1, reading.cover.angle / 2);
			const recline = SPINE_TURN * opened * opened * (3 - 2 * opened);
			spinePivot.rotation.y = -recline;
			coverPivot.rotation.y = recline - reading.cover.angle;
			// Chiuso, i fogli stanno dentro: non si disegnano, e non sfarfallano con il risguardo.
			block.visible = reading.cover.angle > 0.01;
			joint.mesh.visible = reading.cover.angle > 0.2;
			if (!block.visible) return;
			block.position.set(PAGE_PLANE * across, 0, -BLOCK_START);
			const sheet: Sheet = {
				length,
				bottom: OVERHANG + 0.002,
				top: 1 - OVERHANG - 0.002,
				cover: reading.cover.angle
			};
			const angles = [reading.cover.angle, ...reading.leaves.map(({ angle }) => angle), 0];
			for (const [index, leaf] of leaves.entries()) {
				const hinge = reading.leaves[index];
				if (!hinge) continue;
				const above = (angles[index] ?? 0) - hinge.angle;
				// Dietro l'ultima pagina girata c'è la copertina, appena più aperta: nessuna ombra stretta.
				const below = hinge.angle - (angles[index + 2] ?? 0);
				leaf.bend(hinge, sheet, (leaves.length - index) * LEAF_LIFT, above, below);
			}
			if (joint.mesh.visible) {
				model.root.updateWorldMatrix(true, true);
				const inside = front.localToWorld(new THREE.Vector3(PAGE_PLANE - 0.006, 0, -JOINT_REACH));
				model.root.worldToLocal(inside);
				joint.span(inside, block.position, sheet.bottom, sheet.top);
			}
			under.bend(still, sheet, LEAF_LIFT * 0.4, angles.at(-2) ?? COVER_OPEN, COVER_OPEN);
		},
		dispose() {
			for (const texture of Object.values(textures)) texture.dispose();
			for (const leaf of [...leaves, under, joint]) leaf.dispose();
		}
	};
}
