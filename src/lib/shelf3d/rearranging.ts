/**
 * Diffs what was drawn against the new row and assigns each book a move (shuffle.ts). A search during another one picks
 * every book up from where it is, even mid-air.
 */
import type { BookPose, Placement } from './engine.ts';
import { drop, fall, glide, moved, rise, type Move } from './shuffle.ts';

interface Leaving {
	placement: Placement;
	move: Move;
	pose: BookPose;
}

const IN_AIR_PX = 60;
/** Books that stay but were not drawn enter from beyond the edge. */
const BEYOND_PX = 120;
const SPIN = 0.13;

const idOf = ({ item }: Placement): string => item.book.id;

export class Rearranging {
	private readonly moving = new Map<string, Move>();
	private readonly going = new Map<string, Leaving>();
	private drawn = new Map<string, Placement>();
	private ids: ReadonlySet<string> = new Set();
	/** Ids before a change that has not started yet. */
	private before: ReadonlySet<string> | null = null;
	/** Books that hit the plank this step. */
	hits: { placement: Placement; hit: number }[] = [];

	/** Moves are planned on the next step, once positions are known. */
	change(ids: ReadonlySet<string>, animated: boolean): void {
		if (animated) this.before ??= this.ids;
		this.ids = ids;
	}

	moves(id: string): boolean {
		return this.moving.has(id);
	}

	get leaving(): Placement[] {
		return [...this.going.values()].map(({ placement, pose }) => ({ ...placement, pose }));
	}

	pose(placement: Placement): BookPose {
		return this.drawn.get(idOf(placement))?.pose ?? placement.pose;
	}

	/** `row` holds resting poses in order. Returns true while anything moves. */
	step(now: number, row: readonly Placement[], width: number): boolean {
		if (this.before) this.plan(now, row, width, this.before);
		this.before = null;
		this.hits = [];
		this.drawn = new Map(row.map((placement) => [idOf(placement), this.move(now, placement)]));
		for (const [id, leaving] of this.going) {
			const { pose, done } = moved(leaving.move, leaving.placement.pose, now);
			leaving.pose = pose;
			if (done) this.going.delete(id);
		}
		return this.moving.size > 0 || this.going.size > 0;
	}

	private move(now: number, placement: Placement): Placement {
		const id = idOf(placement);
		const move = this.moving.get(id);
		if (!move) return placement;
		const { pose, done, hit } = moved(move, placement.pose, now);
		if (hit > 0) this.hits.push({ placement, hit });
		if (done) this.moving.delete(id);
		return { ...placement, pose };
	}

	private plan(now: number, row: readonly Placement[], width: number, before: ReadonlySet<string>): void {
		const first = this.drawn.size === 0 && this.going.size === 0;
		this.moving.clear();
		const leaving = this.takeAway(now);
		const arriving = row.filter((placement) => !before.has(idOf(placement)));
		const order = new Map(arriving.map((placement, index) => [idOf(placement), index]));
		for (const [index, placement] of row.entries()) {
			const id = idOf(placement);
			const rest = placement.pose;
			const was = this.going.get(id)?.pose ?? this.drawn.get(id)?.pose;
			const turn = order.get(id);
			this.going.delete(id);
			if (was && was.y < rest.y - IN_AIR_PX) this.moving.set(id, fall(now, was));
			else if (!was && turn !== undefined) this.moving.set(id, drop(now, turn, arriving.length, first));
			else {
				const from = was ?? { ...rest, x: Math.max(width, rest.x) + BEYOND_PX };
				this.moving.set(id, glide(now, index, from, rest.x, leaving));
			}
		}
	}

	private takeAway(now: number): boolean {
		const gone = [...this.drawn].filter(([id]) => !this.ids.has(id));
		for (const [index, [id, placement]] of gone.entries()) {
			const move = rise(now, index, gone.length, index % 2 === 0 ? SPIN : -SPIN);
			this.going.set(id, { placement, move, pose: placement.pose });
		}
		return gone.length > 0;
	}
}
