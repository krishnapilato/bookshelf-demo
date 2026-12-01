/**
 * Chi si muove quando i libri cambiano: confronta ciò che si vedeva con ciò che si deve vedere, e dà a ogni libro la sua
 * mossa (shuffle.ts). Una ricerca durante un'altra riprende ogni libro da dov'è, anche a mezz'aria.
 */
import type { BookPose, Placement } from './engine.ts';
import { drop, fall, glide, moved, rise, type Move } from './shuffle.ts';

interface Leaving {
	placement: Placement;
	move: Move;
	pose: BookPose;
}

/** Quanto deve essere sollevato, in pixel, per dirlo a mezz'aria. */
const IN_AIR_PX = 60;
/** Chi resta ma prima non si vedeva entra da oltre il bordo. */
const BEYOND_PX = 120;
/** Quanto ruota chi se ne va, di qua o di là. */
const SPIN = 0.13;

const idOf = ({ item }: Placement): string => item.book.id;

export class Rearranging {
	private readonly moving = new Map<string, Move>();
	private readonly going = new Map<string, Leaving>();
	/** Com'era ogni libro nell'ultimo disegno. */
	private drawn = new Map<string, Placement>();
	private ids: ReadonlySet<string> = new Set();
	/** Quali libri c'erano prima del cambio che deve ancora cominciare. */
	private before: ReadonlySet<string> | null = null;
	/** Chi ha toccato il ripiano in questo istante. */
	hits: { placement: Placement; hit: number }[] = [];

	/** I libri cambiano: al prossimo passo, quando si sa dove stanno, partono. Senza `animated` ci sono e basta. */
	change(ids: ReadonlySet<string>, animated: boolean): void {
		if (animated) this.before ??= this.ids;
		this.ids = ids;
	}

	moves(id: string): boolean {
		return this.moving.has(id);
	}

	/** Quelli che se ne stanno andando, da disegnare insieme agli altri. */
	get leaving(): Placement[] {
		return [...this.going.values()].map(({ placement, pose }) => ({ ...placement, pose }));
	}

	/** La posa di adesso di un libro dello scaffale. */
	pose(placement: Placement): BookPose {
		return this.drawn.get(idOf(placement))?.pose ?? placement.pose;
	}

	/** `row`: i libri al loro posto di riposo, nell'ordine. Vero finché qualcuno si muove. */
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

	/** Chi non serve più se ne va; vero se c'era qualcuno. */
	private takeAway(now: number): boolean {
		const gone = [...this.drawn].filter(([id]) => !this.ids.has(id));
		for (const [index, [id, placement]] of gone.entries()) {
			const move = rise(now, index, gone.length, index % 2 === 0 ? SPIN : -SPIN);
			this.going.set(id, { placement, move, pose: placement.pose });
		}
		return gone.length > 0;
	}
}
