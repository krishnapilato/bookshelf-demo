/**
 * L'ombra stretta dove un libro tocca la tavola: senza, sembrerebbe appoggiato sul niente. Una per libro, tutte in un
 * disegno; se il libro si solleva, si stringe e sparisce.
 */
import * as THREE from 'three';
import type { Placement } from './engine.ts';
import { plankSide } from './measures.ts';

/** Quanto sporge davanti al libro, e da quanto in alto non si vede più (pixel). */
const REACH = 24;
const FADES_AT = 46;
const DARK = 0.62;
/** Il dorso è tondo: sporge di tanto, in altezze di libro, e l'ombra comincia da lì sotto. */
const BULGE = 0.011;

function gradient(): THREE.CanvasTexture {
	const canvas = document.createElement('canvas');
	canvas.width = 4;
	canvas.height = 32;
	const ctx = canvas.getContext('2d');
	if (ctx) {
		for (let y = 0; y < 32; y++) {
			ctx.fillStyle = `rgb(0 0 0 / ${String((y / 31) ** 1.9)})`;
			ctx.fillRect(0, 31 - y, 4, 1);
		}
	}
	return new THREE.CanvasTexture(canvas);
}

export class Contact {
	private readonly mesh: THREE.InstancedMesh;
	private readonly at = new THREE.Object3D();

	constructor(scene: THREE.Scene, capacity: number) {
		// Il lato scuro è quello verso il libro.
		const plane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5);
		const material = new THREE.MeshBasicMaterial({
			map: gradient(),
			color: 0x24160a,
			opacity: DARK,
			transparent: true,
			depthWrite: false
		});
		this.mesh = new THREE.InstancedMesh(plane, material, capacity);
		this.mesh.frustumCulled = false;
		this.mesh.renderOrder = 1;
		scene.add(this.mesh);
	}

	place(
		placements: readonly Placement[],
		width: number,
		height: number,
		floor: number,
		visible: boolean
	): void {
		let count = 0;
		/** Oltre la tavola non c'è niente su cui fare ombra. */
		const edge = width / 2 - plankSide(width);
		this.mesh.visible = visible;
		for (const { pose } of visible ? placements : []) {
			const above = floor - (pose.y + pose.height / 2);
			const near = 1 - Math.min(1, Math.max(0, above) / FADES_AT);
			const left = Math.max(-edge, pose.x - width / 2 - pose.thickness / 2);
			const right = Math.min(edge, pose.x - width / 2 + pose.thickness / 2);
			if (near <= 0 || right <= left || count >= this.mesh.instanceMatrix.count) continue;
			this.at.position.set(
				(left + right) / 2,
				height / 2 - floor + 0.4,
				Math.max(0, pose.z) + pose.height * BULGE
			);
			this.at.scale.set(right - left, 1, REACH * near);
			this.at.updateMatrix();
			this.mesh.setMatrixAt(count++, this.at.matrix);
		}
		this.mesh.count = count;
		this.mesh.instanceMatrix.needsUpdate = true;
	}
}
