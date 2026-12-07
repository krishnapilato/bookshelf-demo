/** Reads the motion table precomputed by the Rust simulation (`npm run physics`), interpolating thickness and distance. */
import { SPINE_HEIGHT } from '#lib/catalog/spine.ts';
import table from './flight-table.json';
import { BOOK_HEIGHT_M, KG_PER_METRE } from './measures.ts';

interface Row {
	duration: number;
	contact: number;
	impulse: number;
	progress: number[];
	swing: number[];
	drop: number[];
}

export interface Motion {
	/** ms. */
	duration: number;
	/** Time of contact, ms. */
	contact: number;
	/** Momentum at contact, kg·m/s. */
	impulse: number;
	at: (ms: number) => { progress: number; swing: number; drop: number };
}

/** Bracketing indices for `value` and the interpolation weight. */
function between(steps: number[], value: number): { low: number; high: number; part: number } {
	const high = Math.min(
		Math.max(
			1,
			steps.findIndex((step) => step >= value)
		),
		steps.length - 1
	);
	const above = value >= (steps.at(-1) ?? 0) ? steps.length - 1 : high;
	const low = above - 1;
	const [a = 0, b = 1] = [steps[low], steps[above]];
	return { low, high: above, part: Math.min(1, Math.max(0, (value - a) / (b - a))) };
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Linear sample; an empty column is zero. */
function sample(column: number[], position: number): number {
	const before = Math.min(Math.floor(position), column.length - 1);
	if (before < 0) return 0;
	const a = column[before] ?? 0;
	return mix(a, column[before + 1] ?? a, position - before);
}

/** Physical thickness in metres from the spine's proportions. */
export function thicknessOf(spine: { width: number }): number {
	return (spine.width / SPINE_HEIGHT) * BOOK_HEIGHT_M;
}

const HEAVY_KG = 0.8;

/** 0 thin to 1 thick. */
export function heaviness(spine: { width: number }): number {
	return Math.min(1, (thicknessOf(spine) * KG_PER_METRE) / HEAVY_KG);
}

/** `spine` thickness and `distance` in metres; `dropped` means released onto the plank. */
export function motionFor(spine: number, distance: number, dropped: boolean): Motion {
	return read(dropped ? table.dropped : table.placed, spine, between(table.distances, distance));
}

const ONLY = { low: 0, high: 0, part: 0 };

/** Sliding back between neighbours, slowed by friction. */
export function pushIn(spine: number): Motion {
	return read(table.pushed, spine, ONLY);
}

function read(rows: Row[][], spine: number, d: ReturnType<typeof between>): Motion {
	const t = between(table.thicknesses, spine);
	const pick = (value: (row: Row) => number): number => {
		const cell = (i: number, j: number) => {
			const row = rows[i]?.[j];
			return row ? value(row) : 0;
		};
		return mix(
			mix(cell(t.low, d.low), cell(t.low, d.high), d.part),
			mix(cell(t.high, d.low), cell(t.high, d.high), d.part),
			t.part
		);
	};
	const duration = pick((row) => row.duration);
	return {
		duration,
		contact: duration * pick((row) => row.contact),
		impulse: pick((row) => row.impulse),
		at(ms) {
			const u = Math.min(1, Math.max(0, ms / duration));
			const value = (column: 'progress' | 'swing' | 'drop', scale: number) =>
				pick((row) => sample(row[column], u * (row[column].length - 1))) / scale;
			return { progress: value('progress', 1e3), swing: value('swing', 1e3), drop: value('drop', 1e5) };
		}
	};
}
