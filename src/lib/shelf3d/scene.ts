/**
 * The 3D shelf. HTML buttons stay the source of truth (layout, keyboard, screen readers); each frame the scene reads
 * their rects and states and draws every 3D book exactly over its button.
 */
import type { ShelfItem } from '#lib/catalog/shelf.ts';
import { getEngine, type Placement } from './engine.ts';
import type { BookEvent, Felt } from './held-book.ts';
import { NEARBY_PX, PLANK_OVERLAP } from './measures.ts';
import { heaviness } from './motion.ts';
import { leanWithin, onPlank } from './on-plank.ts';
import { Rearranging } from './rearranging.ts';
import { lean, leanGoal, Sway, tipped, type Wobble } from './shelf-physics.ts';

export interface SceneBook {
	item: ShelfItem;
	el: HTMLElement;
}

export interface ShelfScene {
	setBooks: (books: SceneBook[]) => void;
	dispose: () => void;
}

interface Lean {
	tilt: number;
	visible: boolean;
	/** Sideways lean into a neighbour's empty slot. */
	side: Wobble;
}

export interface SceneEvents {
	onrendered: () => void;
	/** Books are still waiting to drop in. */
	waiting: () => boolean;
	onevent: (what: BookEvent, felt: Felt) => void;
	/** Scroll speed in px/s. */
	onrolling: (pace: number) => void;
}

/** Angular kick (rad/s) a landing book gives its neighbours. */
const SHAKE = 0.16;
/** Above this scroll speed (px/s), books passing under the pointer do not tilt. */
const PASSING = 260;
const FIRST_BOOKS = 24;

/** Eases towards the target tilt; true while still moving. */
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
	/** Nearby books in shelf order, including those away. */
	row: { placement: Placement; lean: Lean; away: boolean }[];
}

export async function createShelfScene(
	canvas: HTMLCanvasElement,
	modelUrl: string,
	events: SceneEvents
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
	let rolled = false;
	/** The returning book; neighbours make room for it. */
	let returning: string | null = null;
	/** Shaders and first spines are ready, so drawing will not stutter. */
	let warmed = false;
	const sway = new Sway();
	const shuffle = new Rearranging();
	const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
	const container = canvas.parentElement;
	const scroller = container?.querySelector('.scroller');
	const plank = container?.querySelector('[data-part="plank"]');

	function invalidate(): void {
		if (!disposed && warmed && !document.hidden && !frameId) frameId = requestAnimationFrame(frame);
	}

	function restoreBeforePaint(): void {
		if (disposed || !warmed) return;
		cancelAnimationFrame(frameId);
		lastState = '';
		frame(performance.now());
	}

	/** HTML spines are animating on their own; keep redrawing until they settle. */
	function followMoving(): void {
		animateUntil = performance.now() + 2600;
		invalidate();
	}

	function makeRoom(event: Event): void {
		returning = (event.target as HTMLElement).dataset['spine'] ?? null;
		invalidate();
	}

	/** Leans books into gaps, and all of them together while scrolling. */
	function tipBooks({ row, seconds, placements }: Synced, swaying: number, width: number): boolean {
		// With two books away, the gap that matters is the one not being refilled.
		const gapAt = row.findIndex(({ away, placement }) => away && placement.item.book.id !== returning);
		const gap = row[gapAt]?.placement;
		let moving = false;
		for (const [index, { placement, lean: own, away }] of row.entries()) {
			const open = gap !== undefined && !calm.matches;
			const goal = open ? leanGoal(index - gapAt, gap.pose.thickness, placement.pose.height) : 0;
			moving = lean(own.side, goal, !open, seconds) || moving;
			if (away) continue;
			const pose = onPlank(shuffle.pose(placement), width);
			if (!pose) continue;
			const angle = leanWithin(pose, width, own.side.angle + swaying);
			placements.push({ ...placement, pose: tipped(pose, angle) });
		}
		if (!row.some(({ away }) => away)) returning = null;
		return moving;
	}

	function whole(placements: Placement[], width: number): Placement[] {
		return placements.flatMap((placement) => {
			const pose = onPlank(placement.pose, width);
			return pose ? [{ ...placement, pose }] : [];
		});
	}

	function moveBooks(now: number, width: number, synced: Synced): boolean {
		const swaying = !calm.matches && sway.step(scroller?.scrollLeft ?? 0, synced.seconds);
		if (swaying || rolled) events.onrolling(swaying ? sway.speed : 0);
		rolled = swaying;
		const shown = synced.row.flatMap(({ placement, away }) => (away ? [] : [placement]));
		const shuffling = shuffle.step(now, shown, width);
		for (const { placement, hit } of shuffle.hits) land(synced, placement, hit, width);
		const tipping = tipBooks(synced, calm.matches ? 0 : sway.angle, width);
		synced.placements.push(...whole(shuffle.leaving, width));
		return shuffling || swaying || tipping;
	}

	function land({ row }: Synced, { item, pose }: Placement, hit: number, width: number): void {
		events.onevent('thud', { x: (pose.x / width) * 2 - 1, heavy: heaviness(item.spine), force: hit });
		const at = row.findIndex(({ placement }) => placement.item.book.id === item.book.id);
		for (const side of [-1, 1]) {
			const neighbour = row[at + side];
			// Positive angles lean left.
			if (neighbour) neighbour.lean.side.speed -= side * SHAKE * hit;
		}
	}

	/** Unanimated spine offsets, re-measured only when the books change. */
	let layout: { left: number; right: number }[] = [];

	function measure(): void {
		const row = books[0]?.el.offsetParent;
		const base = row instanceof HTMLElement ? row.offsetLeft : 0;
		layout = books.map(({ el }) => {
			const left = base + el.offsetLeft;
			return { left, right: left + el.offsetWidth };
		});
	}

	/** Culls to books near the viewport without touching the rest. */
	function nearby(now: number, width: number): SceneBook[] {
		if (now < animateUntil || !(scroller instanceof HTMLElement)) return books;
		if (layout.length !== books.length) measure();
		const from = scroller.scrollLeft - NEARBY_PX;
		const to = scroller.scrollLeft + width + NEARBY_PX;
		return books.filter((_, i) => {
			const place = layout[i];
			return place !== undefined && place.right >= from && place.left <= to;
		});
	}

	const pointedAt = (el: HTMLElement, id: string): boolean =>
		!shuffle.moves(id) &&
		Math.abs(sway.speed) < PASSING &&
		el.matches(':is(:hover, :focus-visible):not([data-returning])');

	function syncBook({ item, el }: SceneBook, view: DOMRect, into: Synced): void {
		const rect = el.getBoundingClientRect();
		if (rect.right < view.left - NEARBY_PX || rect.left > view.right + NEARBY_PX) {
			leans.delete(item.book.id);
			return;
		}
		const lean = leans.get(item.book.id) ?? { tilt: 0, visible: false, side: { angle: 0, speed: 0 } };
		leans.set(item.book.id, lean);
		const style = getComputedStyle(el);
		// Binary visibility: transparency would switch shader programs mid-animation.
		const visible = style.visibility !== 'hidden' && rect.width > 0 && Number(style.opacity) > 0.5;
		// The flight already ends at rest, so reset the tilt to avoid a second jump on handover.
		if (visible && !lean.visible) lean.tilt = 0;
		lean.visible = visible;
		into.moving = easeTilt(lean, pointedAt(el, item.book.id) ? 1 : 0, into.ease) || into.moving;
		into.state += `|${item.book.id},${String(rect.left)},${String(rect.bottom)},${String(lean.tilt)},${String(visible)}`;
		const away = el.classList.contains('away');
		if (!visible && !away) return;
		const placement: Placement = {
			item,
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
		// After a pause, take a normal step; a long one would snap leaning books upright.
		const since = now - lastFrame;
		const ms = since > 80 || since < 0 ? 1000 / 60 : since;
		lastFrame = now;
		const view = canvas.getBoundingClientRect();
		if (view.width * view.height === 0) return;
		const floor = (plank?.getBoundingClientRect().top ?? view.bottom) + PLANK_OVERLAP - view.top;
		const synced: Synced = {
			ease: 1 - Math.exp(-ms / 90),
			seconds: ms / 1000,
			row: [],
			moving: false,
			floor,
			state: `${String(view.width)}x${String(view.height)}`,
			placements: []
		};
		for (const book of nearby(now, view.width)) syncBook(book, view, synced);
		synced.moving = moveBooks(now, view.width, synced) || synced.moving;
		if (synced.moving || now < animateUntil) invalidate();
		draw(synced);
	}

	function draw({ state, placements, floor, moving }: Synced): void {
		// Always draw the first still frame after motion.
		const same = state === lastState && !moving && !wasMoving;
		wasMoving = moving;
		if (same) return;
		lastState = state;
		// Keep going while spines are still being printed.
		if (engine.drawBooks(canvas, placements, { floor, ground: 1, plank: 1 })) {
			wasMoving = true;
			invalidate();
		}
		if (rendered) return;
		rendered = true;
		events.onrendered();
	}

	/** Does the expensive work before the first book moves. */
	async function warm(): Promise<void> {
		await engine.warm(books.slice(0, FIRST_BOOKS).map(({ item }) => item));
		if (warmed) return;
		warmed = true;
		shuffle.change(new Set(books.map(({ item }) => item.book.id)), events.waiting() && !calm.matches);
		invalidate();
	}

	// Idle shelves schedule no frames and read no layout.
	const resize = new ResizeObserver(() => {
		layout = [];
		invalidate();
	});
	resize.observe(canvas);
	const mutations = new MutationObserver(invalidate);
	if (container)
		mutations.observe(container, {
			subtree: true,
			attributes: true,
			attributeFilter: ['class', 'data-returning', 'style']
		});
	const pointing = ['pointerover', 'pointerout', 'focusin', 'focusout'] as const;
	for (const event of pointing) container?.addEventListener(event, invalidate, { passive: true });
	scroller?.addEventListener('scroll', invalidate, { passive: true });
	container?.addEventListener('shelf:book-return', restoreBeforePaint);
	container?.addEventListener('shelf:moving', followMoving);
	container?.addEventListener('shelf:make-room', makeRoom);
	document.addEventListener('visibilitychange', invalidate);

	return {
		setBooks(next) {
			const appended =
				books.length > 0 && books.every(({ item }, i) => next[i]?.item.book.id === item.book.id);
			const wanted = new Set(next.map(({ item }) => item.book.id));
			books = next;
			layout = [];
			for (const id of leans.keys()) if (!wanted.has(id)) leans.delete(id);
			lastState = '';
			if (warmed) shuffle.change(wanted, !appended && !calm.matches);
			else void warm();
			invalidate();
		},
		dispose() {
			disposed = true;
			cancelAnimationFrame(frameId);
			resize.disconnect();
			mutations.disconnect();
			events.onrolling(0);
			for (const event of pointing) container?.removeEventListener(event, invalidate);
			scroller?.removeEventListener('scroll', invalidate);
			container?.removeEventListener('shelf:book-return', restoreBeforePaint);
			container?.removeEventListener('shelf:moving', followMoving);
			container?.removeEventListener('shelf:make-room', makeRoom);
			document.removeEventListener('visibilitychange', invalidate);
		}
	};
}
