/**
 * Il segnalibro di raso che pende dal libro in mano: una catenella di punti appesa a un filo, che resta indietro quando
 * il libro si muove e poi dondola. Solo conti, provati in strand.test.ts; y sale, in pixel.
 */
export interface Point3 {
	x: number;
	y: number;
	z: number;
}

export const STRAND_POINTS = 8;
/** Gravità in altezze di libro al secondo quadrato: un nastro è leggero, l'aria lo rallenta. */
const GRAVITY = 24;
const AIR = 2.6;
const STEP = 1 / 120;
const ROUNDS = 8;
/** Sotto questa velocità, in altezze al secondo, è fermo. */
const STILL = 0.004;

export class Strand {
	readonly points: Point3[] = Array.from({ length: STRAND_POINTS }, () => ({ x: 0, y: 0, z: 0 }));
	private readonly before: Point3[] = Array.from({ length: STRAND_POINTS }, () => ({ x: 0, y: 0, z: 0 }));
	private ready = false;
	private left = 0;

	/** Dritto, appeso qui: il libro è appena arrivato in mano a qualcuno. */
	reset(): void {
		this.ready = false;
	}

	/** `length` e `height` in pixel. Vero finché dondola. */
	step(anchor: Point3, length: number, height: number, ms: number): boolean {
		if (!this.ready) this.hang(anchor, length);
		this.left = Math.min(0.1, this.left + Math.max(0, ms) / 1000);
		while (this.left >= STEP) {
			this.left -= STEP;
			this.advance(anchor, length / (STRAND_POINTS - 1), height);
		}
		const fastest = Math.max(...this.points.map((point, i) => distance(point, this.before[i] ?? point)));
		return fastest / STEP > STILL * height;
	}

	private hang(anchor: Point3, length: number): void {
		this.ready = true;
		for (const list of [this.points, this.before])
			for (const [i, point] of list.entries())
				Object.assign(point, { ...anchor, y: anchor.y - (length * i) / (STRAND_POINTS - 1) });
	}

	private advance(anchor: Point3, link: number, height: number): void {
		const keep = Math.exp(-AIR * STEP);
		for (const [i, point] of this.points.entries()) {
			const was = this.before[i];
			if (!was || i === 0) continue;
			const next = {
				x: point.x + (point.x - was.x) * keep,
				y: point.y + (point.y - was.y) * keep - GRAVITY * height * STEP * STEP,
				z: point.z + (point.z - was.z) * keep
			};
			Object.assign(was, point);
			Object.assign(point, next);
		}
		Object.assign(this.points[0] ?? {}, anchor);
		Object.assign(this.before[0] ?? {}, anchor);
		for (let round = 0; round < ROUNDS; round++) this.tighten(link);
	}

	/** Ogni tratto torna lungo quanto deve: il raso non si allunga. */
	private tighten(link: number): void {
		for (let i = 1; i < STRAND_POINTS; i++) {
			const [a, b] = [this.points[i - 1], this.points[i]];
			if (!a || !b) continue;
			const gap = distance(a, b);
			const pull = gap === 0 ? 0 : (gap - link) / gap;
			const share = i === 1 ? 0 : 0.5;
			for (const key of ['x', 'y', 'z'] as const) {
				const d = (b[key] - a[key]) * pull;
				a[key] += d * share;
				b[key] -= d * (1 - share);
			}
		}
	}
}

function distance(a: Point3, b: Point3): number {
	return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}
