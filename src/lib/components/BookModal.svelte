<!-- Native <dialog> via showModal(), so the browser handles focus trapping and inertness. -->
<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { asset } from '$app/paths';
	import { useEventListener } from 'runed';
	import { prefersReducedMotion } from 'svelte/motion';
	import { innerHeight, innerWidth } from 'svelte/reactivity/window';
	import Close from '~icons/material-symbols/close-rounded';
	import { SPREADS, spreadText } from '#lib/catalog/pages.ts';
	import type { OpenedBook } from '#lib/catalog/shelf.ts';
	import { flyBack, flyIn, giveWay, openSheet, passShadow } from '#lib/motion/book-flight.ts';
	import { BookHand } from '#lib/motion/book-hand.svelte.ts';
	import { feel } from '#lib/motion/feel.ts';
	import type { Flight3D } from '#lib/shelf3d/held-book.ts';
	import { report } from '#lib/report.ts';
	import { TEXT } from '#lib/text.ts';
	import Book from './Book.svelte';

	interface Props {
		opened: OpenedBook;
		/** The book has left the shelf; the flight draws it from now on. */
		ontakeoff: () => void;
		onclosed: () => void;
		/** The adjacent book, scrolled into view, or null at either end. */
		neighbour: (by: 1 | -1) => Promise<OpenedBook | null>;
		onpass: (next: OpenedBook) => void;
		onreturned: (id: string, source: HTMLElement) => void;
	}

	let { opened, ontakeoff, onclosed, neighbour, onpass, onreturned }: Props = $props();
	const { book, spine, source, shelfFontSize } = $derived(opened);

	const PAGES = SPREADS - 1;

	let contentWidth = $state(820);

	let dialog: HTMLDialogElement | undefined = $state();
	let backdrop: HTMLElement | undefined = $state();
	let slot: HTMLElement | undefined = $state();
	let flyer: HTMLElement | undefined = $state();
	let shadow: HTMLElement | undefined = $state();
	let flightCanvas: HTMLCanvasElement | undefined = $state();
	let flight: Flight3D | null = $state(null);
	/** Falls back to flying the HTML spine. */
	let flight3dFailed = $state(false);

	let closing = false;
	let passing: Promise<void> | null = null;
	const returning: Promise<void>[] = [];
	let mountGeneration = 0;

	/** Flat fallback: the spine lies down, filling the width or half the height. */
	const emSize = $derived(
		Math.min(Math.max(1, contentWidth) / spine.height, ((innerHeight.current ?? 800) * 0.5) / spine.width)
	);

	/** In 3D: as tall as possible without hitting the edges in any rotation. */
	const in3d = $derived(opened.shelf3d && !flight3dFailed);
	const bookHeight = $derived(Math.round(Math.min((innerHeight.current ?? 800) * 0.64, contentWidth * 1.16)));
	const place = $derived(
		in3d
			? { width: Math.round(bookHeight * 0.74), height: bookHeight }
			: { width: Math.round(spine.height * emSize), height: Math.round(spine.width * emSize) }
	);

	/** Open-book height (see pose.ts), used to place the shadow. */
	const openHeight = $derived(Math.min(bookHeight * 0.94, ((innerWidth.current ?? 1280) * 0.97) / 1.5));

	/** Pages turned; null while closed. */
	let page: number | null = $state(null);
	let inHand = $state(false);

	const hand = new BookHand({
		flight: () => (inHand ? flight : null),
		middle: () => {
			const { left = 0, width = 0 } = slot?.getBoundingClientRect() ?? {};
			return left + width / 2;
		},
		onclose: () => void close(),
		onneighbour: (by) => void pass(by)
	});

	/** The cover lifts now and then until the user opens the book, hinting that it can be opened. */
	const HINTS_MS = [420, 6000, 14000];

	$effect(() => {
		if (!inHand || page !== null || prefersReducedMotion.current) return;
		const timers = HINTS_MS.map((ms) => setTimeout(() => flight?.hint(), ms));
		return () => {
			for (const timer of timers) clearTimeout(timer);
		};
	});

	function toggle(): void {
		if (page === null) flight?.open();
		else flight?.shut();
	}

	const PASS_AFTER_MS = 180;

	const NEIGHBOURS: Record<string, 1 | -1> = { PageDown: 1, PageUp: -1 };

	const ARROWS: Record<string, readonly [number, number]> = {
		ArrowLeft: [-30, 0],
		ArrowRight: [30, 0],
		ArrowUp: [0, -24],
		ArrowDown: [0, 24]
	};

	/** Arrows rotate the book, or turn pages when open. Home resets the pose, or shuts the book. */
	function turnWithKeys(event: KeyboardEvent): void {
		const beside = NEIGHBOURS[event.key];
		if (beside && inHand) {
			event.preventDefault();
			void pass(beside);
			return;
		}
		const step = ARROWS[event.key];
		if (!flight || (!step && event.key !== 'Home')) return;
		event.preventDefault();
		if (page !== null) {
			if (!step) flight.shut();
			else if (step[0] !== 0) flight.turnPage(step[0] > 0 ? 1 : -1);
			return;
		}
		if (step) {
			flight.drag(step[0], step[1], 120);
			flight.hold();
		} else flight.reset();
	}

	function flightParts() {
		if (!slot || !flyer || !backdrop || !shadow) return null;
		return {
			source,
			slot,
			flyer,
			backdrop,
			shadow,
			scale: emSize / shelfFontSize,
			tilted: opened.tilted,
			flight
		};
	}

	/** Swaps in the adjacent book while this one returns; the dialog stays open. */
	function pass(by: 1 | -1): Promise<void> {
		passing ??= passTo(by).finally(() => {
			passing = null;
		});
		return passing;
	}

	async function passTo(by: 1 | -1): Promise<void> {
		if (closing || !inHand || !slot || !shadow) return;
		const next = await neighbour(by);
		if (!next) return;
		const leaving = flight;
		const from = { id: book.id, source };
		inHand = false;
		if (leaving) {
			await leaving.shutFully();
			const back = giveWay(leaving, from.source, slot).then(() => {
				onreturned(from.id, from.source);
			});
			returning.push(back);
			passShadow(shadow);
			await new Promise((done) => setTimeout(done, PASS_AFTER_MS));
		} else onreturned(from.id, from.source);
		page = null;
		onpass(next);
		await tick();
		await takeOff();
	}

	async function takeOff(): Promise<void> {
		const generation = ++mountGeneration;
		const prepared = await prepareFlight();
		const parts = flightParts();
		if (generation !== mountGeneration || !parts) {
			prepared?.dispose();
			return;
		}
		flight = prepared;
		void flyIn({ ...parts, flight }).then(() => {
			inHand = generation === mountGeneration && !closing;
		});
		ontakeoff();
	}

	export async function close(): Promise<void> {
		if (closing) return;
		closing = true;
		inHand = false;
		await passing;
		const parts = flightParts();
		try {
			if (parts && (flight || !opened.shelf3d || flight3dFailed))
				await Promise.all([flyBack(parts), ...returning]);
		} catch (error) {
			report('flying the book back', error);
		} finally {
			dialog?.close();
			onclosed();
		}
	}

	async function prepareFlight(): Promise<Flight3D | null> {
		const canvas = flightCanvas;
		if (!opened.shelf3d || !canvas) return null;
		try {
			const { createFlight } = await import('#lib/shelf3d/flight.ts');
			return await createFlight(
				canvas,
				{ shelf: asset('models/book-shelf.glb'), hand: asset('models/book.glb') },
				{ book, spine },
				() => {
					page = flight?.page ?? null;
				},
				feel
			);
		} catch (error) {
			report('3D flight unavailable, the flat spine flies instead', error);
			flight3dFailed = true;
			return null;
		}
	}

	onMount(() => {
		dialog?.showModal();
		void (async () => {
			await tick();
			const parts = flightParts();
			if (!parts) return;
			const sheet = openSheet(parts);
			await takeOff();
			sheet.reveal();
		})();
		return () => {
			mountGeneration++;
			flight?.dispose();
		};
	});

	useEventListener(
		() => dialog,
		'cancel',
		(event) => {
			event.preventDefault();
			void close();
		}
	);

	useEventListener(
		() => dialog,
		'click',
		(event) => {
			const target = event.target as HTMLElement;
			const outside = target === dialog || target === backdrop || target.hasAttribute('data-dismiss');
			if (outside && !hand.swiped) void close();
			hand.swiped = false;
		}
	);
</script>

<dialog bind:this={dialog} aria-labelledby="book-title" onkeydown={turnWithKeys}>
	<div class="backdrop" bind:this={backdrop}></div>
	<canvas class="flight" bind:this={flightCanvas} aria-hidden="true"></canvas>

	<!-- Arrow keys on the dialog offer the same as dragging. -->
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<div
		class="content"
		class:three-d={in3d}
		class:over={hand.over}
		class:gripped={hand.gripped}
		data-dismiss
		onpointerdown={(event) => {
			hand.down(event);
		}}
		onpointermove={(event) => {
			hand.move(event);
		}}
		onpointerup={(event) => {
			hand.up(event);
		}}
		onpointercancel={(event) => {
			hand.up(event);
		}}
		onpointerleave={() => {
			hand.leave();
		}}
		onwheel={(event) => {
			hand.wheel(event);
		}}
	>
		<div class="measure" bind:clientWidth={contentWidth}></div>
		<div
			class="slot"
			class:three-d={in3d}
			class:open={page !== null}
			bind:this={slot}
			style:width="{place.width}px"
			style:height="{place.height}px"
			style:--reading="{openHeight}px"
		>
			<div class="shadow" bind:this={shadow}></div>
			<Book {book} {spine} bind:ref={flyer} class="flyer" aria-hidden="true" style="font-size: {emSize}px" />
		</div>

		<h2 id="book-title" class="sr-only">{book.title}, {book.author}</h2>
		<p class="sr-only" aria-live="polite">{page === null ? '' : spreadText(book, page)}</p>
	</div>

	{#if in3d && flight}
		<div class="tools" inert={!inHand}>
			{#if page !== null}
				<button type="button" onclick={() => flight?.turnPage(-1)}>{TEXT.book.before}</button>
			{/if}
			<button type="button" onclick={toggle}>{page === null ? TEXT.book.open : TEXT.book.shut}</button>
			{#if page !== null && page < PAGES}
				<button type="button" onclick={() => flight?.turnPage(1)}>{TEXT.book.after}</button>
			{/if}
		</div>
	{/if}

	<button type="button" class="close" onclick={close} aria-label={TEXT.book.close}>
		<Close aria-hidden="true" />
	</button>
</dialog>

<style>
	dialog {
		position: fixed;
		inset: 0;
		width: 100%;
		max-width: none;
		height: 100%;
		max-height: none;
		margin: 0;
		padding: 0;
		border: 0;
		outline: none;
		overflow: hidden auto;
		color: var(--md-on-surface);
		background: transparent;
	}

	dialog::backdrop {
		background: transparent;
	}

	.backdrop {
		position: fixed;
		inset: 0;
		background: color-mix(in srgb, var(--md-surface) 70%, transparent);
		backdrop-filter: blur(8px) saturate(0.8);
	}

	/* The 3D flight spans the viewport; the content layer above it passes clicks through. */
	.flight {
		position: fixed;
		inset: 0;
		width: 100%;
		height: 100%;
		pointer-events: none;
		z-index: 2;
	}

	.content {
		position: relative;
		z-index: 1;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		box-sizing: border-box;
		width: 100%;
		max-width: 1240px;
		min-height: 100%;
		margin: 0 auto;
		padding: 24px clamp(16px, 4vw, 48px);
		font-size: calc(18px * var(--ui-scale));
		line-height: 1.5;
	}

	.slot {
		position: relative;
		flex: none;
	}

	.measure {
		width: 100%;
		height: 0;
	}

	/* Appears only once the book lands. */
	.shadow {
		position: absolute;
		inset: 62% 3% -34%;
		pointer-events: none;
		background: radial-gradient(closest-side, rgb(28 39 51 / 26%), rgb(28 39 51 / 0%));
	}

	.slot :global(.flyer) {
		position: absolute;
		top: 50%;
		left: 50%;
		margin-top: calc(var(--height) / -2);
		margin-left: calc(var(--width) / -2);
		transform: rotate(90deg);
	}

	.content.three-d {
		touch-action: none;
	}

	.content.over {
		cursor: var(--cursor-grab);
	}

	.content.gripped {
		cursor: var(--cursor-grabbing);
	}

	.slot.three-d .shadow {
		transition: inset 900ms var(--md-ease-effects);
		inset: 94% 2% -8%;
	}

	.slot.three-d.open .shadow {
		inset: calc(50% + var(--reading) * 0.49) calc(50% - var(--reading) * 0.66)
			calc(50% - var(--reading) * 0.63);
	}

	/* Keyboard-only controls: pointer users open the book by touching it. */
	.tools {
		position: fixed;
		right: 0;
		bottom: calc(16px + env(safe-area-inset-bottom));
		left: 0;
		z-index: 3;
		display: flex;
		gap: 8px;
		justify-content: center;
		pointer-events: none;
		opacity: 0;
	}

	.tools:has(:focus-visible) {
		opacity: 1;
	}

	.tools button {
		display: inline-flex;
		align-items: center;
		height: 48px;
		padding: 0 20px;
		border: 0;
		border-radius: var(--md-shape-full);
		font: inherit;
		font-size: calc(15px * var(--ui-scale));
		font-weight: 600;
		color: var(--md-on-surface-variant);
		background: var(--md-surface-container-high);
	}

	/* In 3D the HTML spine only holds the layout slot. */
	.slot.three-d :global(.flyer) {
		visibility: hidden;
	}

	/* Esc or an outside click closes; the button shows for keyboard users and on touch screens. */

	/* Above the gesture layer. */
	.close {
		position: fixed;
		z-index: 3;
		top: calc(16px + env(safe-area-inset-top));
		right: calc(16px + env(safe-area-inset-right));
		display: grid;
		place-items: center;
		width: 48px;
		height: 48px;
		padding: 0;
		border: 0;
		border-radius: 50%;
		color: var(--md-on-surface-variant);
		background: var(--md-surface-container-high);
		cursor: pointer;
		opacity: 0;
	}

	.close:focus-visible {
		opacity: 1;
	}

	@media (hover: none) {
		.close {
			opacity: 1;
		}
	}
</style>
