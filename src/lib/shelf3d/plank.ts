/** Solid oak plank with a live (slightly wavy) front edge. The texture (blender/wood.py) wraps the profile unrolled. */
import * as THREE from 'three';
import oak from './wood/oak.webp?url';
import relief from './wood/oak-relief.webp?url';

/** Scene pixels. */
const IMAGE_LENGTH = 1716;
const IMAGE_ACROSS = 244;
const BACK = -292;
const FRONT = 62;
const THICK = 33;
const ROUND = 5;
const UNDER = 26;
const SEGMENTS = 120;
/** The front edge is nearer the camera and looks wider; this keeps the plank inside the view. */
const FRONT_SCALE = 1800 / (1800 - FRONT);
const MARGIN = 6;

export interface Wood {
	map: THREE.Texture;
	relief: THREE.Texture;
}

export async function loadWood(anisotropy: number): Promise<Wood> {
	const loader = new THREE.TextureLoader();
	const [map, bumps] = await Promise.all([loader.loadAsync(oak), loader.loadAsync(relief)]);
	map.colorSpace = THREE.SRGBColorSpace;
	for (const texture of [map, bumps]) {
		texture.wrapS = texture.wrapT = THREE.MirroredRepeatWrapping;
		texture.anisotropy = anisotropy;
	}
	return { map, relief: bumps };
}

/** Cross-section from the back of the top to under the front, with the texture coordinate along it. */
function profile(): { z: number; y: number; along: number }[] {
	const points: { z: number; y: number }[] = [BACK, -180, -90, -30, 0, 30, FRONT - ROUND].map((z) => ({
		z,
		y: 0
	}));
	for (const [cy, from] of [
		[-ROUND, Math.PI / 2],
		[ROUND - THICK, 0]
	] as const) {
		for (let i = 1; i <= 4; i++) {
			const angle = from - ((i / 4) * Math.PI) / 2;
			points.push({ z: FRONT - ROUND + ROUND * Math.cos(angle), y: cy + ROUND * Math.sin(angle) });
		}
		if (from > 0) points.push({ z: FRONT, y: -THICK / 2 });
	}
	points.push({ z: FRONT - UNDER, y: -THICK });
	let along = 0;
	return points.map((point, i) => {
		const before = points[i - 1];
		if (before) along += Math.hypot(point.z - before.z, point.y - before.y);
		return { ...point, along };
	});
}

/** Deterministic waviness of the live edge. */
const wander = (x: number): number =>
	2.1 * Math.sin(x * 0.0083 + 1.3) + 1.3 * Math.sin(x * 0.0217 + 4.1) + 0.5 * Math.sin(x * 0.071 + 0.4);

export class Plank {
	readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
	private readonly points = profile();
	private width = 0;

	constructor({ map, relief: bumps }: Wood) {
		const geometry = new THREE.PlaneGeometry(1, 1, SEGMENTS, this.points.length - 1);
		const color = new Float32Array(geometry.getAttribute('position').count * 3);
		geometry.setAttribute('color', new THREE.BufferAttribute(color, 3));
		const material = new THREE.MeshStandardMaterial({
			map,
			bumpMap: bumps,
			bumpScale: 2.2,
			roughnessMap: bumps,
			roughness: 0.92,
			vertexColors: true,
			transparent: true
		});
		this.mesh = new THREE.Mesh(geometry, material);
		this.mesh.receiveShadow = true;
		this.mesh.castShadow = true;
		this.mesh.frustumCulled = false;
	}

	place(floor: number, view: number, strength: number): void {
		this.mesh.visible = strength > 0;
		this.mesh.material.opacity = strength;
		this.mesh.position.y = floor;
		if (view !== this.width) this.build(view);
		this.width = view;
	}

	private build(view: number): void {
		const { geometry } = this.mesh;
		const position = geometry.getAttribute('position');
		const uv = geometry.getAttribute('uv');
		const color = geometry.getAttribute('color');
		const width = (view - MARGIN * 2) / FRONT_SCALE;
		const length = this.points.at(-1)?.along ?? 1;
		// The texture ends where the underside begins and mirrors past its own width.
		const image = length - UNDER;
		for (const [row, { z, y, along }] of this.points.entries()) {
			// Darker towards the wall.
			const depth = Math.min(1, Math.max(0, (z - BACK) / (FRONT - BACK)));
			const shade = 0.52 + 0.48 * Math.min(1, depth * 1.25);
			for (let column = 0; column <= SEGMENTS; column++) {
				const at = row * (SEGMENTS + 1) + column;
				const x = (column / SEGMENTS - 0.5) * width;
				const edge = Math.max(0, (z - FRONT + ROUND * 3) / (ROUND * 3));
				position.setXYZ(at, x, y, z + (wander(x) - 3) * edge);
				uv.setXY(at, x / IMAGE_LENGTH + 0.5, Math.max(0, image - along) / IMAGE_ACROSS);
				color.setXYZ(at, shade, shade, shade);
			}
		}
		for (const attribute of [position, uv, color]) attribute.needsUpdate = true;
		geometry.computeVertexNormals();
	}
}
