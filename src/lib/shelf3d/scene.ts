/**
 * Scaffale in 3D. I bottoni HTML restano la fonte di verità (posizione, ricerca, filtri,
 * tastiera, screen reader): a ogni fotogramma la scena legge i loro rettangoli e stati
 * e mette ogni libro 3D esattamente sopra il suo bottone.
 */
import type { ShelfItem } from '#lib/catalog/shelf.ts';
import { getEngine, type Placement } from './engine.ts';
import { NEARBY_PX } from './measures.ts';
import { lean, leanGoal, slidAway, Sway, tipped, type Wobble } from './shelf-physics.ts';

export interface SceneBook {
	item: ShelfItem;
	el: HTMLElement;
}

export interface ShelfScene {
	setBooks: (books: SceneBook[]) => void;
	dispose: () => void;
}

/** Quanto è piegato verso chi guarda, e se si vedeva. */
interface Lean {
	tilt: number;
	visible: boolean;
	/** Quanto pende di lato, nel vuoto di un vicino. */
	side: Wobble;
}

/** Un libro che non è più tra quelli cercati, e quando ha cominciato a uscire. */
interface Leaving {
	placement: Placement;
	since: number;
}

/** Insegue la posa voluta (1 piegato, 0 dritto). Restituisce true finché il libro si sta muovendo. */
function easeTilt(lean: Lean, target: number, ease: number): boolean {
	lean.tilt += (target - lean.tilt) * ease;
	if (Math.abs(target - lean.tilt) >= 0.001) return true;
	lean.tilt = target;
	return false;
}

interface Synced {
	ease: number;
	seconds: number;
	moving: boolean;
	floor: number;
	state: string;
	placements: Placement[];
	/** Tutti i libri vicini, anche quello uscito, nell'ordine dello scaffale. */
	row: { placement: Placement; lean: Lean; away: boolean }[];
}

export async function createShelfScene(
	canvas: HTMLCanvasElement,
	modelUrl: string,
	onRendered?: () => void
): Promise<ShelfScene> {
	const engine = await getEngine(modelUrl);

	const leans = new Map<string, Lean>();
	let books: SceneBook[] = [];
	let lastState = '';
	let lastFrame = performance.now();
	let frameId = 0;
	let animateUntil = 0;
	let disposed = false;
	let rendered = false;
	let wasMoving = false;
	/** Il libro che sta rientrando: i vicini gli fanno posto. */
	let returning: string | null = null;
	let leaving: Leaving[] = [];
	let lastRow: Placement[] = [];
	const sway = new Sway();
	const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
	const container = canvas.parentElement;
	const scroller = container?.querySelector('.scroller');

	function invalidate(): void {
		if (!disposed && !document.hidden && !frameId) frameId = requestAnimationFrame(frame);
	}

	function restoreBeforePaint(): void {
		if (disposed) return;
		cancelAnimationFrame(frameId);
		lastState = '';
		frame(performance.now());
	}

	/** Lo scaffale si smonta: si ridisegna finché i dorsi HTML si muovono. */
	function followLeaving(): void {
		animateUntil = performance.now() + 2200;
		invalidate();
	}

	function makeRoom(event: Event): void {
		returning = (event.target as HTMLElement).dataset['spine'] ?? null;
		invalidate();
	}

	/** I libri pendono verso il vuoto, e tutti insieme quando lo scaffale scorre. */
	function tipBooks({ row, seconds, placements }: Synced, swaying: number): boolean {
		const gapAt = row.findIndex(({ away }) => away);
		const gap = row[gapAt]?.placement;
		let moving = false;
		for (const [index, { placement, lean: own, away }] of row.entries()) {
			const open = gap !== undefined && gap.item.book.id !== returning && !calm.matches;
			const goal = open ? leanGoal(index - gapAt, gap.pose.thickness, placement.pose.height) : 0;
			moving = lean(own.side, goal, !open, seconds) || moving;
			if (!away) placements.push({ ...placement, pose: tipped(placement.pose, own.side.angle + swaying) });
		}
		if (gapAt < 0) returning = null;
		return moving;
	}

	/** La fisica dei libri in piedi; vero finché qualcosa si muove. */
	function moveBooks(now: number, width: number, synced: Synced): boolean {
		lastRow = synced.row.flatMap(({ placement, away }) => (away ? [] : [placement]));
		const swaying = !calm.matches && sway.step(scroller?.scrollLeft ?? 0, synced.seconds);
		const tipping = tipBooks(synced, calm.matches ? 0 : sway.angle);
		return drawLeaving(now, width, synced.placements) || swaying || tipping;
	}

	/** Chi non è più cercato arretra e scivola via, dietro agli altri. */
	function drawLeaving(now: number, width: number, placements: Placement[]): boolean {
		leaving = leaving.filter(({ placement, since }) => {
			const pose = slidAway(placement.pose, width, now - since);
			if (pose) placements.push({ ...placement, pose });
			return pose !== null;
		});
		return leaving.length > 0;
	}

	/** Un libro copia posizione, misure e opacità del suo bottone; lontano dalla vista non si disegna. */
	function syncBook({ item, el }: SceneBook, view: DOMRect, into: Synced): void {
		const rect = el.getBoundingClientRect();
		const nearby = rect.right >= view.left - NEARBY_PX && rect.left <= view.right + NEARBY_PX;
		if (!nearby) {
			leans.delete(item.book.id);
			return;
		}
		const lean = leans.get(item.book.id) ?? { tilt: 0, visible: false, side: { angle: 0, speed: 0 } };
		leans.set(item.book.id, lean);
		const style = getComputedStyle(el);
		const visible = style.visibility !== 'hidden' && rect.width > 0;
		// Il volo termina già nella posa di riposo: nessun secondo scatto al passaggio di superficie.
		if (visible && !lean.visible) lean.tilt = 0;
		lean.visible = visible;
		const lifted = el.matches(':is(:hover, :focus-visible):not([data-returning])');
		into.moving = easeTilt(lean, lifted ? 1 : 0, into.ease) || into.moving;
		into.floor = Math.min(into.floor, rect.bottom - view.top);
		into.state += `|${item.book.id},${String(rect.left)},${String(rect.bottom)},${String(lean.tilt)},${style.opacity},${style.visibility}`;
		const away = el.classList.contains('away');
		if (!visible && !away) return;
		const placement: Placement = {
			item,
			opacity: Number(style.opacity),
			pose: {
				x: rect.left + rect.width / 2 - view.left,
				y: rect.top + rect.height / 2 - view.top,
				z: 0,
				thickness: rect.width,
				height: rect.height,
				tilt: lean.tilt,
				roll: 0,
				yaw: 0
			}
		};
		into.row.push({ placement, lean, away });
	}

	function frame(now: number): void {
		frameId = 0;
		if (disposed || document.hidden) return;
		// Dopo una pausa si riparte da un passo normale: uno lungo farebbe scattare i libri che si raddrizzano.
		const since = now - lastFrame;
		const ms = since > 80 || since < 0 ? 1000 / 60 : since;
		lastFrame = now;
		const view = canvas.getBoundingClientRect();
		if (view.width * view.height === 0) return;
		const synced: Synced = {
			ease: 1 - Math.exp(-ms / 90),
			seconds: ms / 1000,
			row: [],
			moving: false,
			floor: view.height,
			state: `${String(view.width)}x${String(view.height)}`,
			placements: []
		};
		for (const book of books) syncBook(book, view, synced);
		synced.moving = moveBooks(now, view.width, synced) || synced.moving;
		if (synced.moving || now < animateUntil) invalidate();
		draw(synced);
	}

	function draw({ state, placements, floor, moving }: Synced): void {
		// Anche il primo fotogramma fermo: quello prima aveva ancora i libri in movimento.
		const same = state === lastState && !moving && !wasMoving;
		wasMoving = moving;
		if (same) return;
		lastState = state;
		engine.drawBooks(canvas, placements, { floor, ground: 1 });
		if (rendered) return;
		rendered = true;
		onRendered?.();
	}

	// Nessun rAF e nessuna lettura del layout a scaffale fermo.
	const resize = new ResizeObserver(invalidate);
	resize.observe(canvas);
	const mutations = new MutationObserver(invalidate);
	if (container)
		mutations.observe(container, {
			subtree: true,
			attributes: true,
			attributeFilter: ['class', 'data-returning', 'style']
		});
	const events = ['pointerover', 'pointerout', 'focusin', 'focusout'] as const;
	for (const event of events) container?.addEventListener(event, invalidate, { passive: true });
	scroller?.addEventListener('scroll', invalidate, { passive: true });
	container?.addEventListener('dorso:book-return', restoreBeforePaint);
	container?.addEventListener('dorso:leave', followLeaving);
	container?.addEventListener('dorso:make-room', makeRoom);
	document.addEventListener('visibilitychange', invalidate);

	return {
		setBooks(next) {
			books = next;
			const wanted = new Set(next.map(({ item }) => item.book.id));
			if (!calm.matches) {
				const since = performance.now();
				for (const placement of lastRow)
					if (!wanted.has(placement.item.book.id)) leaving.push({ placement, since });
				leaving = leaving.filter(({ placement }) => !wanted.has(placement.item.book.id));
			}
			lastRow = [];
			for (const id of leans.keys()) if (!wanted.has(id)) leans.delete(id);
			animateUntil = performance.now() + 1000 + Math.min(next.length, 50) * 26;
			lastState = '';
			invalidate();
		},
		dispose() {
			disposed = true;
			cancelAnimationFrame(frameId);
			resize.disconnect();
			mutations.disconnect();
			for (const event of events) container?.removeEventListener(event, invalidate);
			scroller?.removeEventListener('scroll', invalidate);
			container?.removeEventListener('dorso:book-return', restoreBeforePaint);
			container?.removeEventListener('dorso:leave', followLeaving);
			container?.removeEventListener('dorso:make-room', makeRoom);
			document.removeEventListener('visibilitychange', invalidate);
		}
	};
}
