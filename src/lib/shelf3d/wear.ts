/** L'età di un libro si vede: la carta ingiallisce e il rivestimento si consuma dove lo si tocca. */
import * as THREE from 'three';

/** Dopo quanti anni un libro è vecchio quanto può sembrare. */
const OLD = 70;

/** 0 nuovo, 1 molto vissuto. Senza anno, un libro di mezza età. */
export function age(year: number | null, now = new Date().getFullYear()): number {
	if (year === null) return 0.3;
	return Math.min(1, Math.max(0, (now - year) / OLD));
}

/** Da bianco avorio a paglierino: la carta vecchia è più calda e appena più scura, mai marrone. */
export function ageTint(year: number | null): THREE.Color {
	const t = age(year);
	return new THREE.Color(1 - 0.03 * t, 1 - 0.08 * t, 1 - 0.22 * t);
}

/** Un caso ripetibile: lo stesso libro ha sempre gli stessi segni. */
export function seeded(text: string): () => number {
	let state = 0x811c9dc5;
	for (const char of text) state = Math.imul(state ^ char.charCodeAt(0), 0x01000193);
	return () => {
		state = (state + 0x6d2b79f5) | 0;
		let t = Math.imul(state ^ (state >>> 15), 1 | state);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}
