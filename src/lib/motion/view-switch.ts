/**
 * Dallo scaffale all'elenco e ritorno: ogni libro esce dal suo posto, vola con il suo peso e arriva nell'altro.
 *
 *   1. stacco   — le righe si chiudono verso il dorso (o i libri si sporgono), uno dopo l'altro;
 *   2. cambio   — la pagina passa all'altra vista, che nasce vuota;
 *   3. arrivo   — i libri volano: nell'elenco la riga si apre da dietro il dorso appena arriva, sullo scaffale
 *                 ognuno cade per l'ultimo centimetro;
 *   4. passaggio di mano — i libri 3D lasciano il posto a quelli della pagina, identici.
 */
import type { ShelfItem } from '#lib/catalog/shelf.ts';
import { matchingEyeHeight } from '#lib/shelf3d/book-model.ts';
import { BOOK_HEIGHT_M, plankSide } from '#lib/shelf3d/measures.ts';
import { getEngine, type Engine, type Stage as EngineStage } from '#lib/shelf3d/engine.ts';
import { motionFor, thicknessOf } from '#lib/shelf3d/motion.ts';
import { contactOf, durationOf, easeInOut, mix, poseAt } from './flight-path.ts';
import { closeRow, openRow } from './list-rows.ts';
import { allRows, anySpine, plank, rowOf, scrollerOf, shelf, shelfDrawing, spineOf } from './shelf-dom.ts';
import { near, offstage, poseOf, travellers, type Traveller } from './travellers.ts';

type View = 'shelf' | 'list';
type ShelfStage = Required<Omit<EngineStage, 'plank'>>;

/** Il volo dei libri da una vista all'altra. Lo guida routes/+page.svelte: lift, cambio di pagina, land, release. */
export interface ViewFlight {
	/** I libri si staccano dalla vista di partenza. */
	lift: () => Promise<void>;
	/** La vista d'arrivo è nella pagina, vuota: i libri ci volano dentro. */
	land: () => Promise<void>;
	/** La vista d'arrivo si disegna da sola: il palcoscenico sparisce. */
	release: () => Promise<void>;
	/** Qualcosa è andato storto: tutto torna com'era, subito. */
	abort: () => void;
}

const LIFT_MS = 560;
const LIFT_STEP_MS = 34;
/** Con tanti libri il passo si accorcia: la partenza dura sempre al massimo così. */
const MAX_LIFT_STAGGER_MS = 800;
/** Tra un libro e il successivo, all'arrivo. */
const STAGGER_MS = 62;
const MAX_STAGGER_MS = 880;
/** La riga comincia ad aprirsi un attimo prima che il libro arrivi. */
const ROW_BEFORE_MS = 190;
/** Vista quasi frontale: nell'elenco il dorso è piatto. */
const LIST_EYE = 90;

/** Le due immagini sono identiche: basta un velo, per non vedere il cambio. */
const HANDOVER_MS = 90;

const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

function shelfStage(): ShelfStage {
	const bounds = shelf()?.getBoundingClientRect();
	// La base dei libri, non il ripiano: lui sta ancora entrando, loro sono già al posto che avranno.
	const spine = anySpine()?.getBoundingClientRect();
	const edge = parseFloat(getComputedStyle(shelf() ?? document.body).getPropertyValue('--plank-edge')) || 0;
	const view = bounds && { top: bounds.top, height: bounds.height - edge };
	return {
		floor: spine?.bottom ?? window.innerHeight,
		ground: 1,
		eyeHeight: view ? matchingEyeHeight(view, { top: 0, height: window.innerHeight }) : LIST_EYE
	};
}

/** Il ripiano se ne va quando la pagina lo ha già tolto: resta una copia, che svanisce. */
function farewellPlank(hidden: HTMLElement[]): (() => void) | null {
	const original = plank();
	if (!original) return null;
	const rect = original.getBoundingClientRect();
	const copy = original.cloneNode(true) as HTMLElement;
	copy.removeAttribute('data-part');
	// La copia di un disegno nasce vuota.
	const drawn = original.querySelector('canvas');
	if (drawn) copy.querySelector('canvas')?.getContext('2d')?.drawImage(drawn, 0, 0);
	// Stili suoi: quelli del componente vincerebbero su una classe, e la copia finirebbe in fondo alla pagina.
	Object.assign(copy.style, {
		position: 'fixed',
		zIndex: '4',
		margin: '0',
		pointerEvents: 'none',
		left: `${String(rect.left)}px`,
		top: `${String(rect.top)}px`,
		width: `${String(rect.width)}px`
	});
	document.body.append(copy);
	original.style.visibility = 'hidden';
	hidden.push(original);
	return () => {
		void copy
			.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 780, easing: 'ease-in-out', fill: 'forwards' })
			.finished.finally(() => {
				copy.remove();
			});
	};
}

/** Tiene i libri mentre passano: dove sono, cosa è nascosto sotto, quando hanno finito. */
class Stage implements ViewFlight {
	private frame = 0;
	private readonly began = performance.now();
	private stage: ShelfStage;
	private target: ShelfStage;
	private stageStart = Infinity;
	private finish: (() => void) | undefined;
	private leavePlank: (() => void) | null = null;
	/** Ciò che è nascosto mentre lo disegna il palcoscenico: alla fine torna visibile. */
	private hidden: HTMLElement[] = [];
	private readonly timers: ReturnType<typeof setTimeout>[] = [];

	constructor(
		private readonly canvas: HTMLCanvasElement,
		private readonly engine: Engine,
		private readonly books: Traveller[],
		private readonly from: View
	) {
		this.stage =
			from === 'shelf' ? shelfStage() : { floor: window.innerHeight, ground: 0, eyeHeight: LIST_EYE };
		this.target = this.stage;
		// Il primo fotogramma combacia con la pagina: solo dopo si nasconde quello che c'era sotto.
		this.render(this.began);
		this.cutLikeShelf();
		canvas.style.visibility = 'visible';
		this.hideSource();
	}

	/**
	 * Ai lati il palcoscenico finisce dove finisce lo scaffale, per tutto il volo: un libro non si vede mai dove, finito il
	 * volo, non ci sarebbe. I libri nell'elenco stanno al centro e non se ne accorgono.
	 */
	private cutLikeShelf(): void {
		const bounds = shelf()?.getBoundingClientRect();
		if (!bounds) return;
		const side = bounds.left + plankSide(bounds.width);
		this.canvas.style.setProperty('--cut', `${String(side)}px`);
	}

	private hideSource(): void {
		this.hidden =
			this.from === 'shelf' ? shelfDrawing() : this.books.flatMap(({ item }) => spineOf(item.book.id) ?? []);
		for (const element of this.hidden) element.style.visibility = 'hidden';
		if (this.from === 'shelf') {
			// I dorsi hanno una visibilità loro, che vince su quella della fila.
			for (const { item } of this.books) {
				const spine = spineOf(item.book.id);
				if (spine) this.hidden.push(spine);
			}
			for (const element of this.hidden) element.style.visibility = 'hidden';
		}
	}

	/** Ombre e punto di vista passano dalla vista di partenza a quella d'arrivo. */
	private currentStage(now: number): ShelfStage {
		const t = easeInOut((now - this.stageStart) / 1200);
		return {
			floor: this.target.ground > 0 ? this.target.floor : this.stage.floor,
			ground: mix(this.stage.ground, this.target.ground, t),
			eyeHeight: mix(this.stage.eyeHeight, this.target.eyeHeight, t)
		};
	}

	private render(now: number): void {
		this.engine.drawBooks(
			this.canvas,
			this.books.flatMap(({ item, pose, flight }) =>
				flight?.landed && this.from === 'shelf' ? [] : [{ item, pose }]
			),
			this.currentStage(now)
		);
	}

	/** Ridisegna a ogni fotogramma finché `update` dice che c'è ancora movimento. */
	private loop(update: (now: number) => boolean): Promise<void> {
		cancelAnimationFrame(this.frame);
		this.finish?.();
		return new Promise((done) => {
			this.finish = done;
			const tick = (now: number) => {
				const going = update(now);
				this.render(now);
				if (going) {
					this.frame = requestAnimationFrame(tick);
					return;
				}
				this.finish = undefined;
				done();
			};
			this.frame = requestAnimationFrame(tick);
		});
	}

	lift(): Promise<void> {
		const start = performance.now();
		const leaving = this.books.filter((book) => book.near);
		const order = new Map(leaving.map((book, index) => [book, index]));
		const step = Math.min(LIFT_STEP_MS, MAX_LIFT_STAGGER_MS / leaving.length);
		if (this.from === 'list') {
			for (const [book, index] of order) {
				const row = rowOf(book.item.book.id);
				if (row) closeRow(row, index * step);
			}
			for (const row of allRows()) {
				if (!leaving.some(({ item }) => rowOf(item.book.id) === row)) row.style.visibility = 'hidden';
			}
		}
		if (this.from === 'shelf') this.leavePlank = farewellPlank(this.hidden);
		const total = LIFT_MS + leaving.length * step;
		const rise = this.from === 'shelf' ? 0.05 : 0.16;
		const forward = this.from === 'shelf' ? 90 : 46;
		return this.loop((now) => {
			for (const book of this.books) {
				const delay = (order.get(book) ?? 0) * step;
				const t = easeInOut((now - start - delay) / LIFT_MS);
				const { home } = book;
				book.pose = {
					...home,
					y: home.y - home.height * rise * t,
					z: forward * t,
					tilt: t
				};
			}
			return now - start < total;
		});
	}

	land(): Promise<void> {
		const to: View = this.from === 'shelf' ? 'list' : 'shelf';
		this.scrollToFirst(to);
		this.cutLikeShelf();
		this.target = to === 'shelf' ? shelfStage() : { ...this.stage, ground: 0, eyeHeight: LIST_EYE };
		this.stageStart = performance.now() + (to === 'shelf' ? 200 : 0);
		const height = Math.max(
			...this.books.map(({ home }) => home.height),
			anySpine()?.getBoundingClientRect().height ?? 0
		);
		const scale = height / BOOK_HEIGHT_M;
		this.leavePlank?.();
		this.leavePlank = null;
		this.schedule(to, scale);
		return this.loop((now) => {
			let going = false;
			for (const book of this.books) {
				const { flight } = book;
				if (!flight || flight.landed) continue;
				const ms = now - flight.start;
				going = true;
				if (ms < 0) continue;
				book.pose = poseAt(flight, ms, scale);
				if (ms >= durationOf(flight)) {
					flight.landed = true;
					book.pose = flight.to;
					const spine = to === 'list' ? spineOf(book.item.book.id) : null;
					if (spine) spine.style.visibility = '';
				}
			}
			return going;
		});
	}

	/** I libri partono nell'ordine in cui si leggono; quelli che arrivano fuori vista non si aspettano. */
	private schedule(to: View, scale: number): void {
		const now = performance.now();
		const arriving = this.books.filter(({ item }) => spineOf(item.book.id));
		const step = Math.min(STAGGER_MS, MAX_STAGGER_MS / Math.max(1, arriving.length - 1));
		for (const [index, book] of arriving.entries()) {
			const spine = spineOf(book.item.book.id);
			if (!spine) continue;
			const target = poseOf(spine);
			const arrives = near(spine, target);
			if (!arrives && !book.near) continue;
			if (to === 'list') spine.style.visibility = 'hidden';
			const end = arrives ? target : offstage(spine, target);
			const distance = Math.hypot(end.x - book.pose.x, end.y - book.pose.y) / scale;
			const motion = motionFor(thicknessOf(book.item.spine), distance, to === 'shelf');
			const start = now + index * step;
			book.flight = { from: book.pose, to: end, motion, start, landed: false };
			const contact = start - now + contactOf(book.flight);
			if (to === 'list') this.revealRow(book.item.book.id, contact);
		}
	}

	private revealRow(id: string, contact: number): void {
		const timer = setTimeout(
			() => {
				const row = rowOf(id);
				if (row) openRow(row);
			},
			Math.max(0, contact - ROW_BEFORE_MS)
		);
		this.timers.push(timer);
	}

	/** L'altra vista riparte dal primo libro che si vedeva, non dall'inizio. */
	private scrollToFirst(to: View): void {
		const id = this.books.find(({ visible }) => visible)?.item.book.id;
		const spine = id ? spineOf(id) : null;
		const scroller = spine && scrollerOf(spine);
		if (!spine || !scroller) return;
		const view = scroller.getBoundingClientRect();
		const row = id ? rowOf(id) : null;
		const element = to === 'list' ? (row ?? spine) : spine;
		const rect = element.getBoundingClientRect();
		if (to === 'list') scroller.scrollTop += rect.top - view.top - 4;
		else scroller.scrollLeft += rect.left - view.left - 24;
	}

	async release(): Promise<void> {
		for (const row of allRows()) row.style.visibility = '';
		await this.canvas.animate([{ opacity: 1 }, { opacity: 0 }], { duration: HANDOVER_MS, fill: 'forwards' })
			.finished;
		this.abort();
	}

	abort(): void {
		cancelAnimationFrame(this.frame);
		for (const timer of this.timers) clearTimeout(timer);
		this.finish?.();
		this.leavePlank?.();
		for (const element of this.hidden) element.style.visibility = '';
		for (const name of ['visibility', '--cut']) this.canvas.style.removeProperty(name);
		for (const animation of this.canvas.getAnimations()) animation.cancel();
	}
}

/** Quanto si aspetta, al massimo, che il palcoscenico sia pronto: oltre, il cambio avviene senza volo. */
const PREPARE_MS = 2200;

export async function startViewSwitch(
	canvas: HTMLCanvasElement,
	modelUrl: string,
	items: readonly ShelfItem[],
	from: View
): Promise<ViewFlight | null> {
	const books = travellers(items);
	if (books.length === 0) return null;
	const engine = await Promise.race([
		getEngine(modelUrl).then(async (ready) => {
			await ready.warm(books.map(({ item }) => item));
			return ready;
		}),
		wait(PREPARE_MS).then(() => null)
	]);
	return engine ? new Stage(canvas, engine, books, from) : null;
}
