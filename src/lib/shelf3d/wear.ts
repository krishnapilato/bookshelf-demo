/** Ageing: yellowed paper and worn cloth. */
import * as THREE from 'three';

/** Years until a book looks as old as it can. */
const OLD = 70;

/** 0 new, 1 well-worn; unknown years count as middle-aged. */
export function age(year: number | null, now = new Date().getFullYear()): number {
	if (year === null) return 0.3;
	return Math.min(1, Math.max(0, (now - year) / OLD));
}

/** Ivory to straw: warmer and slightly darker, never brown. */
export function ageTint(year: number | null): THREE.Color {
	const t = age(year);
	return new THREE.Color(1 - 0.03 * t, 1 - 0.08 * t, 1 - 0.22 * t);
}

/** Seeded PRNG so a book always shows the same marks. */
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
