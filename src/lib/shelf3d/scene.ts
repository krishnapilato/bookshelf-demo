/**
 * Scaffale in 3D. I bottoni HTML restano la fonte di verità (posizione, ricerca, filtri,
 * tastiera, screen reader): a ogni fotogramma la scena legge i loro rettangoli e stati
 * e mette ogni libro 3D esattamente sopra il suo bottone.
 */
import * as THREE from 'three';
import type { ShelfItem } from '#lib/catalog/shelf.ts';
import {
	addLights,
	alignCamera,
	createBook,
	createBookKit,
	createRenderer,
	createShadowRoom,
	fitShadows,
	LEAN,
	loadBookModel,
	placeLights,
	setOpacity,
	sizeBook,
	TILT,
	type Book3D
} from './book-model.ts';
import { NEARBY_PX } from './measures.ts';

export interface SceneBook {
	item: ShelfItem;
	el: HTMLElement;
}

export interface ShelfScene {
	setBooks: (books: SceneBook[]) => void;
	dispose: () => void;
}

interface Placed {
	book: Book3D;
	tilt: number;
}

/** Insegue la posa voluta (1 piegato, 0 dritto). Restituisce true finché il libro si sta muovendo. */
function easeTilt(entry: Placed, target: number, ease: number): boolean {
	entry.tilt += (target - entry.tilt) * ease;
	if (Math.abs(target - entry.tilt) >= 0.001) return true;
	entry.tilt = target;
	return false;
}

/** Copia sul libro 3D posizione, misure e opacità del suo bottone, poi applica la piega. */
function mirrorButton(
	{ book, tilt }: Placed,
	rect: DOMRect,
	opacity: number,
	centerX: number,
	centerY: number
): void {
	book.root.position.set(
		rect.left + rect.width / 2 - centerX,
		centerY - rect.bottom,
		LEAN * rect.height * tilt
	);
	book.root.rotation.x = TILT * tilt;
	sizeBook(book, rect.width, rect.height);
	setOpacity(book, opacity);
}

export async function createShelfScene(
	canvas: HTMLCanvasElement,
	modelUrl: string,
	onRendered?: () => void
): Promise<ShelfScene> {
	const model = await loadBookModel(modelUrl);
	const renderer = createRenderer(canvas);
	const scene = new THREE.Scene();
	const camera = new THREE.PerspectiveCamera();
	const lights = addLights(scene);
	const shadows = createShadowRoom(scene);
	const kit = createBookKit(renderer, model);

	const placed = new Map<string, Placed>();
	let books: SceneBook[] = [];
	let lastState = '';
	let lastSize = '';
	let lastFrame = performance.now();
	let frameId = 0;
	let animateUntil = 0;
	let disposed = false;
	let rendered = false;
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

	function remove(id: string, entry: Placed): void {
		scene.remove(entry.book.root);
		entry.book.dispose();
		placed.delete(id);
	}

	function layoutView(width: number, height: number): void {
		renderer.setSize(width, height, false);
		alignCamera(camera, width, height);
		fitShadows(lights, width, height);
	}

	/** Mensola e parete seguono la base dei libri, che si muove mentre i dorsi salgono. */
	function placeFloor(floor: number, width: number, height: number): void {
		shadows.place(floor, width, height);
		placeLights(lights, floor);
	}

	function syncBook(
		{ item, el }: SceneBook,
		view: DOMRect,
		ease: number,
		centerX: number,
		centerY: number
	): { moving: boolean; floor: number; state: string } | undefined {
		const rect = el.getBoundingClientRect();
		let entry = placed.get(item.book.id);
		const nearby = rect.right >= view.left - NEARBY_PX && rect.left <= view.right + NEARBY_PX;
		if (!nearby) {
			if (entry) remove(item.book.id, entry);
			return undefined;
		}
		if (!entry) {
			const book = createBook(kit, item, false);
			scene.add(book.root);
			entry = { book, tilt: 0 };
			placed.set(item.book.id, entry);
		}
		const style = getComputedStyle(el);
		const visible = style.visibility !== 'hidden' && rect.width > 0;
		// Il volo termina già nella posa di riposo: nessun secondo scatto al passaggio di canvas.
		if (visible && !entry.book.root.visible) entry.tilt = 0;
		entry.book.root.visible = visible;
		const lifted = el.matches(':is(:hover, :focus-visible):not([data-returning])');
		const moving = easeTilt(entry, lifted ? 1 : 0, ease);
		mirrorButton(entry, rect, Number(style.opacity), centerX, centerY);
		return {
			moving,
			floor: centerY - rect.bottom,
			state: `${item.book.id},${String(rect.left)},${String(rect.bottom)},${String(entry.tilt)},${style.opacity},${style.visibility}`
		};
	}

	function syncBooks(
		view: DOMRect,
		ease: number,
		centerX: number,
		centerY: number,
		size: string
	): { moving: boolean; floor: number; state: string } {
		let floor = -view.height / 2;
		let moving = false;
		let state = size;
		for (const book of books) {
			const result = syncBook(book, view, ease, centerX, centerY);
			if (!result) continue;
			moving = result.moving || moving;
			floor = Math.max(floor, result.floor);
			state += `|${result.state}`;
		}
		return { moving, floor, state };
	}

	function frame(now: number): void {
		frameId = 0;
		if (disposed || document.hidden) return;
		const ease = 1 - Math.exp(-Math.min(now - lastFrame, 50) / 90);
		lastFrame = now;
		const view = canvas.getBoundingClientRect();
		if (view.width <= 0 || view.height <= 0) return;
		const centerX = view.left + view.width / 2;
		const centerY = view.top + view.height / 2;
		const size = `${String(view.width)}x${String(view.height)}`;
		const { moving, floor, state } = syncBooks(view, ease, centerX, centerY, size);
		if (moving || now < animateUntil) invalidate();
		if (state === lastState && !moving) return;
		if (size !== lastSize) layoutView(view.width, view.height);
		placeFloor(floor, view.width, view.height);
		lastSize = size;
		lastState = state;
		renderer.render(scene, camera);
		if (!rendered) {
			rendered = true;
			onRendered?.();
		}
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
	document.addEventListener('visibilitychange', invalidate);

	return {
		setBooks(next) {
			books = next;
			const wanted = new Set(next.map(({ item }) => item.book.id));
			for (const [id, entry] of placed) if (!wanted.has(id)) remove(id, entry);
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
			document.removeEventListener('visibilitychange', invalidate);
			for (const [id, entry] of placed) remove(id, entry);
			kit.dispose();
			shadows.dispose();
			for (const light of lights) light.shadow.dispose();
			renderer.dispose();
		}
	};
}
