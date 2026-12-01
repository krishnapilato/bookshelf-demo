/** Un foglio di carta: due facce stampate, una forma che si curva, e l'ombra dei fogli vicini. */
import * as THREE from 'three';
import { curled, sheetShape, wedgeLight, type Hinge } from './reading.ts';

const STEPS = 22;
const ROWS = 12;
const JOINT_STEPS = 10;
/** Quanto disegno prende il nastro, che è stretto. */
const JOINT_SHARE = 0.12;
/** La carta riflette luce da ogni parte: anche dove è in ombra resta calda, mai grigia come il vetro. */
const GLOW = 0.2;

/** Le misure di un foglio, e quanto è aperta la copertina sopra di lui. */
export interface Sheet {
	length: number;
	bottom: number;
	top: number;
	cover: number;
}

export interface Face {
	map: THREE.Texture;
	color: THREE.Color;
}

/** Le due facce hanno la stessa forma ma luci diverse: solo i colori dei vertici sono di ognuna. */
function faceGeometry(shape: THREE.BufferGeometry): THREE.BufferGeometry {
	const geometry = new THREE.BufferGeometry();
	geometry.setIndex(shape.index);
	for (const name of ['position', 'normal', 'uv']) geometry.setAttribute(name, shape.getAttribute(name));
	const vertices = (STEPS + 1) * (ROWS + 1);
	geometry.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(vertices * 3).fill(1), 3));
	return geometry;
}

function paper({ map, color }: Face, side: THREE.Side): THREE.MeshStandardMaterial {
	return new THREE.MeshStandardMaterial({
		map,
		color,
		side,
		roughness: 1,
		vertexColors: true,
		emissive: color.clone().multiply(new THREE.Color(1, 0.96, 0.88)),
		emissiveMap: map,
		emissiveIntensity: GLOW
	});
}

/** Dà a un foglio il colore della sua carta. */
function dye({ material }: THREE.Mesh, color: THREE.Color): void {
	const sheet = material as THREE.MeshStandardMaterial;
	sheet.color.copy(color);
	sheet.emissive.copy(color).multiply(WARMTH);
}

const WARMTH = new THREE.Color(1, 0.96, 0.88);

/** Quanta luce arriva, colonna per colonna, tra due fogli aperti di così. */
function light(geometry: THREE.BufferGeometry, gap: number): void {
	const color = geometry.getAttribute('color');
	for (let column = 0; column <= STEPS; column++) {
		const value = wedgeLight(gap, column / STEPS);
		for (let row = 0; row <= ROWS; row++) {
			// L'ombra sulla carta è bruna: il blu si spegne prima del rosso.
			color.setXYZ(row * (STEPS + 1) + column, value, value ** 1.08, value ** 1.22);
		}
	}
	color.needsUpdate = true;
}

/** La piega della carta da guardia: un nastro che unisce l'interno della copertina al primo foglio, e copre il vuoto. */
export class Joint {
	readonly mesh: THREE.Mesh;
	private readonly geometry = new THREE.PlaneGeometry(1, 1, JOINT_STEPS, 1);

	constructor(face: Face) {
		const material = paper(face, THREE.DoubleSide);
		material.vertexColors = false;
		this.mesh = new THREE.Mesh(this.geometry, material);
		this.mesh.receiveShadow = true;
		this.mesh.frustumCulled = false;
		// Il nastro è stretto: del disegno prende una striscia, non tutto il foglio schiacciato.
		const uv = this.geometry.getAttribute('uv');
		for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * JOINT_SHARE);
	}

	/** Dall'interno della copertina alla cucitura, con la carta che cede un poco verso il dorso. */
	span(cover: THREE.Vector3, seam: THREE.Vector3, bottom: number, top: number): void {
		const position = this.geometry.getAttribute('position');
		const sag = 0.02 * Math.hypot(cover.x - seam.x, cover.z - seam.z);
		for (let i = 0; i <= JOINT_STEPS; i++) {
			const t = i / JOINT_STEPS;
			const x = cover.x + (seam.x - cover.x) * t - sag * Math.sin(Math.PI * t);
			const z = cover.z + (seam.z - cover.z) * t;
			position.setXYZ(i, x, top, z);
			position.setXYZ(i + JOINT_STEPS + 1, x, bottom, z);
		}
		position.needsUpdate = true;
		this.geometry.computeVertexNormals();
	}

	tint(color: THREE.Color): void {
		dye(this.mesh, color);
	}
}

export class Leaf {
	readonly meshes: readonly [THREE.Mesh, THREE.Mesh];
	private readonly shape = new THREE.PlaneGeometry(1, 1, STEPS, ROWS);
	/** La forma che ha adesso: se non cambia, non si rifà. */
	private state = '';

	constructor(recto: Face, verso: Face) {
		this.meshes = [
			new THREE.Mesh(faceGeometry(this.shape), paper(recto, THREE.FrontSide)),
			new THREE.Mesh(faceGeometry(this.shape), paper(verso, THREE.BackSide))
		];
		for (const mesh of this.meshes) {
			mesh.receiveShadow = true;
			mesh.frustumCulled = false;
		}
		this.meshes[0].castShadow = true;
	}

	/** `above` e `below`: quanto sono aperti, rispetto a questo, il foglio prima e quello dopo. */
	bend(
		hinge: Hinge,
		{ length, bottom, top, cover }: Sheet,
		lift: number,
		above: number,
		below: number
	): void {
		const state = [hinge.angle, hinge.bend, hinge.curl, cover, length, above, below].join();
		if (state === this.state) return;
		this.state = state;
		const position = this.shape.getAttribute('position');
		const points = sheetShape(hinge, length, STEPS, cover);
		const shift = lift * Math.cos(hinge.angle);
		for (let row = 0; row <= ROWS; row++) {
			const y = top + ((bottom - top) * row) / ROWS;
			for (const [column, flat] of points.entries()) {
				const at = hinge.curl > 0.002 ? curled(points, column, (y - bottom) / length, hinge, length) : null;
				const { out, back } = at ?? flat;
				position.setXYZ(row * (STEPS + 1) + column, out + shift, at ? bottom + at.up * length : y, -back);
			}
		}
		position.needsUpdate = true;
		this.shape.computeVertexNormals();
		light(this.meshes[0].geometry, above);
		light(this.meshes[1].geometry, below);
	}

	tint(color: THREE.Color): void {
		for (const mesh of this.meshes) dye(mesh, color);
	}
}
