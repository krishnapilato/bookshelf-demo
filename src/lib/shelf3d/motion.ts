/**
 * Come si muove un libro portato a mano. I conti li fa `physics/` in Rust (massa, aria, inerzia, caduta) e li scrive
 * in flight-table.json con `npm run physics`: qui si legge la tabella, interpolando tra spessori e distanze.
 */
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
	/** Millisecondi. */
	duration: number;
	/** Quando tocca il suo posto, in millisecondi. */
	contact: number;
	/** Quantità di moto al contatto, kg·m/s: quanto lo sente il ripiano. */
	impulse: number;
	at: (ms: number) => { progress: number; swing: number; drop: number };
}

/** Dove cade `value` tra i gradini della tabella: i due vicini e quanto pesa il secondo. */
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

/** Il valore di una colonna a metà tra due istanti; una colonna vuota vale sempre zero. */
function sample(column: number[], position: number): number {
	const before = Math.min(Math.floor(position), column.length - 1);
	if (before < 0) return 0;
	const a = column[before] ?? 0;
	return mix(a, column[before + 1] ?? a, position - before);
}

/** Lo spessore vero di un dorso, in metri, dalle sue proporzioni sullo scaffale. */
export function thicknessOf(spine: { width: number }): number {
	return (spine.width / SPINE_HEIGHT) * BOOK_HEIGHT_M;
}

/** Quanto pesa un libro spesso, kg: oltre, si sente uguale. */
const HEAVY_KG = 0.8;

/** Quanto si sente il suo peso: 0 sottile, 1 spesso. */
export function heaviness(spine: { width: number }): number {
	return Math.min(1, (thicknessOf(spine) * KG_PER_METRE) / HEAVY_KG);
}

/** `spine`: spessore in metri. `distance`: strada in metri. `dropped`: la mano lo lascia sul ripiano. */
export function motionFor(spine: number, distance: number, dropped: boolean): Motion {
	return read(dropped ? table.dropped : table.placed, spine, between(table.distances, distance));
}

const ONLY = { low: 0, high: 0, part: 0 };

/** Rimettere un libro tra i vicini: lo stringono, quindi rallenta. */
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
