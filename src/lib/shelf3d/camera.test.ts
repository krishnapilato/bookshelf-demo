import { expect, test } from 'vitest';
import * as THREE from 'three';
import { alignCamera, matchingEyeHeight, VIEW_HEIGHT } from './book-model.ts';

test.each([
	{ width: 1280, height: 720, shelfTop: 194, shelfHeight: 380 },
	{ width: 390, height: 844, shelfTop: 192, shelfHeight: 500 },
	{ width: 1920, height: 1080, shelfTop: 280, shelfHeight: 550 }
])('the flight and shelf project every corner to the same pixel at $width px', (view) => {
	const shelf = { top: view.shelfTop, height: view.shelfHeight, width: view.width * 0.95 };
	const flight = { top: 0, height: view.height, width: view.width };
	const a = new THREE.PerspectiveCamera();
	const b = new THREE.PerspectiveCamera();
	alignCamera(a, shelf.width, shelf.height, VIEW_HEIGHT);
	alignCamera(b, flight.width, flight.height, matchingEyeHeight(shelf, flight));
	a.updateMatrixWorld();
	b.updateMatrixWorld();
	const project = (camera: THREE.PerspectiveCamera, box: typeof flight, x: number, y: number, z: number) => {
		const point = new THREE.Vector3(x - view.width / 2, box.top + box.height / 2 - y, z).project(camera);
		return new THREE.Vector2(
			view.width / 2 + (point.x * box.width) / 2,
			box.top + ((1 - point.y) * box.height) / 2
		);
	};
	// Points off the z=0 plane (rounded spine, boards, pages) are what would reveal a jump.
	for (const x of [40, view.width / 2, view.width - 40]) {
		for (const y of [view.shelfTop + 100, view.shelfTop + view.shelfHeight]) {
			for (const z of [-210, 0, 5]) {
				expect(project(a, shelf, x, y, z).distanceTo(project(b, flight, x, y, z))).toBeLessThan(0.001);
			}
		}
	}
});
