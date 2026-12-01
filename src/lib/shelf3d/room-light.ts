/**
 * La stanza che si riflette sul libro in mano: una finestra alta a sinistra, il soffitto chiaro, una lampada calda, il
 * pavimento di legno. Nessuna immagine: poche luci piatte in una scatola, sfocate una volta sola.
 */
import * as THREE from 'three';

function panel(
	color: number,
	power: number,
	size: [number, number],
	at: [number, number, number]
): THREE.Mesh {
	const mesh = new THREE.Mesh(
		new THREE.PlaneGeometry(...size),
		new THREE.MeshBasicMaterial({
			color: new THREE.Color(color).multiplyScalar(power),
			side: THREE.DoubleSide
		})
	);
	mesh.position.set(...at);
	mesh.lookAt(0, 0, 0);
	return mesh;
}

export function roomLight(renderer: THREE.WebGLRenderer): THREE.Texture {
	const room = new THREE.Scene();
	room.background = new THREE.Color(0x8d9096);
	room.add(
		panel(0xf4f8ff, 9, [5, 7], [-7, 3.5, 4]),
		panel(0xf4f8ff, 5, [1.6, 7], [-3, 3.5, 8]),
		panel(0xffffff, 2.4, [14, 14], [0, 8, 0]),
		panel(0xffffff, 2.6, [9, 4], [1.5, 1.5, 9]),
		panel(0xffdcae, 5, [1.8, 1.8], [7, 2.5, 5]),
		panel(0x5a4a38, 0.8, [16, 16], [0, -7, 0])
	);
	const blur = new THREE.PMREMGenerator(renderer);
	const { texture } = blur.fromScene(room, 0.03);
	blur.dispose();
	return texture;
}
