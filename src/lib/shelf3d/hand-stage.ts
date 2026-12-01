/**
 * La superficie su cui si vedono i libri in mano: di solito uno, due mentre uno rientra e il vicino esce. Un solo ciclo
 * di animazione per tutti, e un solo disegno per fotogramma.
 */
import type { ShelfItem } from '#lib/catalog/shelf.ts';
import { loadBookModel } from './book-model.ts';
import { getEngine, idle, type Engine } from './engine.ts';
import { createHandKit, HandBook, type HandKit } from './hand-book.ts';
import type { BookModels } from './held-book.ts';

/** Un passo di animazione: falso quando non c'è più niente da muovere. */
type Step = (now: number) => boolean;

/** Dopo lo scaffale si lascia passare la caduta dei libri: scaldare il telaio costa, e lì si vedrebbe. */
const WARM_AFTER_MS = 2600;

export class HandStage {
	canvas: HTMLCanvasElement | null = null;
	private readonly kit: HandKit;
	private readonly books: HandBook[] = [];
	/** Quelli che si vedono, dal più lontano al più vicino. */
	private shown: HandBook[] = [];
	private readonly steps = new Map<object, Step>();
	private frame = 0;
	private ticking = false;

	constructor(
		private readonly engine: Engine,
		model: Awaited<ReturnType<typeof loadBookModel>>
	) {
		this.kit = createHandKit(engine.renderer, model);
	}

	private free(): HandBook {
		const found = this.books.find(({ busy }) => !busy);
		if (found) return found;
		const book = new HandBook(this.kit);
		this.books.push(book);
		return book;
	}

	/** Un libro sotto il dito: si veste già, e quando lo si apre è pronto. */
	prepare(item: ShelfItem): void {
		if (this.books.some((book) => book.item?.book.id === item.book.id)) return;
		void this.free().dress(item);
	}

	async borrow(item: ShelfItem): Promise<HandBook> {
		const dressed = this.books.find((book) => !book.busy && book.item?.book.id === item.book.id);
		const book = dressed ?? this.free();
		book.busy = true;
		await book.dress(item);
		this.shown.push(book);
		return book;
	}

	giveBack(book: HandBook): void {
		book.busy = false;
		this.shown = this.shown.filter((other) => other !== book);
		this.draw();
	}

	/** Due telai, uno per volta, quando non c'è altro da fare. */
	async warm(): Promise<void> {
		while (this.books.length < 2) {
			await idle();
			const book = new HandBook(this.kit);
			this.books.push(book);
			await book.warm();
		}
	}

	run(owner: object, step: Step): void {
		this.steps.set(owner, step);
		if (!this.frame && !this.ticking) this.frame = requestAnimationFrame(this.tick);
	}

	halt(owner: object): void {
		this.steps.delete(owner);
	}

	private readonly tick = (now: number): void => {
		this.frame = 0;
		this.ticking = true;
		for (const [owner, step] of [...this.steps]) {
			// Un passo può finire e farne partire un altro: si toglie solo se è ancora lui.
			if (!step(now) && this.steps.get(owner) === step) this.steps.delete(owner);
		}
		this.ticking = false;
		this.draw();
		if (this.steps.size > 0) this.frame = requestAnimationFrame(this.tick);
	};

	/** Durante un fotogramma si aspetta che tutti si siano mossi. */
	draw(): void {
		if (this.ticking || !this.canvas) return;
		this.engine.drawScenes(this.canvas, this.shown);
	}
}

let stage: Promise<HandStage> | null = null;

export function getHandStage(models: BookModels): Promise<HandStage> {
	stage ??= Promise.all([getEngine(models.shelf), loadBookModel(models.hand)]).then(
		([engine, model]) => new HandStage(engine, model)
	);
	stage.catch(() => {
		stage = null;
	});
	return stage;
}

/** Veste un libro prima che voli; se la mano non è ancora pronta, lo farà il volo. */
export async function prepareBook(models: BookModels, item: ShelfItem): Promise<void> {
	try {
		(await getHandStage(models)).prepare(item);
	} catch {
		// Il volo riproverà da sé, e dirà lui cosa non va.
	}
}

/** Scarica in anticipo ciò che serve al primo volo. Se non arriva, se ne accorgerà il volo. */
export async function prepareHand(models: BookModels): Promise<void> {
	try {
		const ready = await getHandStage(models);
		await new Promise((done) => setTimeout(done, WARM_AFTER_MS));
		await ready.warm();
	} catch {
		// Il volo riproverà da sé, e dirà lui cosa non va.
	}
}
