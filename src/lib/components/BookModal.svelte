<!--
  È un <dialog> nativo aperto con showModal(): focus intrappolato e resto della pagina inerte
  li gestisce il browser. Esc e il clic fuori chiudono con l'animazione di ritorno.
-->
<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { asset } from '$app/paths';
	import { useEventListener } from 'runed';
	import { innerHeight } from 'svelte/reactivity/window';
	import Close from '~icons/material-symbols/close-rounded';
	import type { OpenedBook } from '#lib/catalog/shelf.ts';
	import { flyBack, flyIn, openSheet } from '#lib/motion/book-flight.ts';
	import type { Flight3D } from '#lib/shelf3d/flight.ts';
	import { report } from '#lib/report.ts';
	import Book from './Book.svelte';

	interface Props {
		opened: OpenedBook;
		/** Il libro lascia lo scaffale: da qui in poi lo disegna il volo. */
		ontakeoff: () => void;
		onclosed: () => void;
	}

	let { opened, ontakeoff, onclosed }: Props = $props();
	const { book, spine, source, shelfFontSize } = $derived(opened);

	let contentWidth = $state(820);

	let dialog: HTMLDialogElement | undefined = $state();
	let backdrop: HTMLElement | undefined = $state();
	let slot: HTMLElement | undefined = $state();
	let flyer: HTMLElement | undefined = $state();
	let shadow: HTMLElement | undefined = $state();
	let flightCanvas: HTMLCanvasElement | undefined = $state();
	/** Il volo in 3D: c'è solo se anche lo scaffale è in 3D. */
	let flight: Flight3D | null = $state(null);
	/** Se il volo 3D non parte, vola il dorso HTML. */
	let flight3dFailed = $state(false);

	let closing = false;
	let mountGeneration = 0;

	/** Senza 3D si vede solo il dorso, sdraiato: riempie la larghezza, o mezza altezza se è molto spesso. */
	const emSize = $derived(
		Math.min(Math.max(1, contentWidth) / spine.height, ((innerHeight.current ?? 800) * 0.5) / spine.width)
	);

	/** In 3D il libro è in mano, di tre quarti: alto quanto si può, senza toccare i bordi comunque lo si giri. */
	const in3d = $derived(opened.shelf3d && !flight3dFailed);
	const bookHeight = $derived(Math.round(Math.min((innerHeight.current ?? 800) * 0.64, contentWidth * 1.16)));
	const place = $derived(
		in3d
			? { width: Math.round(bookHeight * 0.74), height: bookHeight }
			: { width: Math.round(spine.height * emSize), height: Math.round(spine.width * emSize) }
	);

	/** Dove e quando era il dito all'ultimo movimento; null se il libro non è in mano. */
	let grip: { x: number; y: number; at: number } | null = $state(null);

	/** Girato una volta, il suggerimento non serve più. */
	let turned = $state(false);

	function grab(event: PointerEvent): void {
		if (!flight || event.button !== 0) return;
		turned = true;
		(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
		grip = { x: event.clientX, y: event.clientY, at: event.timeStamp };
		flight.hold();
	}

	function turn(event: PointerEvent): void {
		if (!grip || !flight) return;
		flight.drag(event.clientX - grip.x, event.clientY - grip.y, event.timeStamp - grip.at);
		grip = { x: event.clientX, y: event.clientY, at: event.timeStamp };
	}

	/** Tenuto fermo un attimo prima di lasciarlo, il libro resta dov'è. */
	const STILL_MS = 90;

	function letGo(event: PointerEvent): void {
		if (!grip || !flight) return;
		if (event.timeStamp - grip.at > STILL_MS) flight.hold();
		grip = null;
		flight.release();
	}

	const ARROWS: Record<string, readonly [number, number]> = {
		ArrowLeft: [-30, 0],
		ArrowRight: [30, 0],
		ArrowUp: [0, -24],
		ArrowDown: [0, 24]
	};

	/** Le frecce girano il libro, Home lo rimette di tre quarti. */
	function turnWithKeys(event: KeyboardEvent): void {
		const step = ARROWS[event.key];
		if (!flight || (!step && event.key !== 'Home')) return;
		event.preventDefault();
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

	async function close(): Promise<void> {
		const parts = flightParts();
		if (closing || !parts) return;
		closing = true;
		if (flight || !opened.shelf3d || flight3dFailed) await flyBack(parts);
		dialog?.close();
		onclosed();
	}

	async function prepareFlight(): Promise<Flight3D | null> {
		const canvas = flightCanvas;
		if (!opened.shelf3d || !canvas) return null;
		try {
			const { createFlight } = await import('#lib/shelf3d/flight.ts');
			return await createFlight(canvas, asset('models/book.glb'), { book, spine });
		} catch (error) {
			report('volo 3D del libro, vola il dorso piatto', error);
			flight3dFailed = true;
			return null;
		}
	}

	onMount(() => {
		const generation = ++mountGeneration;
		dialog?.showModal();
		void (async () => {
			await tick();
			const parts = flightParts();
			if (!parts) return;
			const sheet = openSheet(parts);
			const prepared = await prepareFlight();
			if (generation !== mountGeneration || closing) {
				prepared?.dispose();
				return;
			}
			flight = prepared;
			flyIn({ ...parts, flight });
			ontakeoff();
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
			if (target === dialog || target === backdrop || target.hasAttribute('data-dismiss')) void close();
		}
	);
</script>

<dialog bind:this={dialog} aria-labelledby="book-title" onkeydown={turnWithKeys}>
	<div class="backdrop" bind:this={backdrop}></div>
	<canvas class="flight" bind:this={flightCanvas} aria-hidden="true"></canvas>

	<div class="content" data-dismiss>
		<div class="measure" bind:clientWidth={contentWidth}></div>
		<!-- Le frecce della scheda fanno lo stesso: il trascinamento non è l'unico modo. -->
		<!-- svelte-ignore a11y_no_static_element_interactions -->
		<div
			class="slot"
			class:three-d={in3d}
			class:gripped={grip !== null}
			bind:this={slot}
			onpointerdown={grab}
			onpointermove={turn}
			onpointerup={letGo}
			onpointercancel={letGo}
			ondblclick={() => flight?.reset()}
			style:width="{place.width}px"
			style:height="{place.height}px"
		>
			<div class="shadow" bind:this={shadow}></div>
			<Book {book} {spine} bind:ref={flyer} class="flyer" aria-hidden="true" style="font-size: {emSize}px" />
		</div>

		<h2 id="book-title" class="sr-only">{book.title}, {book.author}</h2>
		{#if in3d && !turned}<p class="hint">Trascina per girarlo</p>{/if}
	</div>

	<button type="button" class="close" onclick={close} aria-label="Chiudi la scheda">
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

		/* Lo scaffale dietro si intravede, così nessuno si chiede dove sia finito. */
		background: color-mix(in srgb, var(--md-surface) 70%, transparent);
		backdrop-filter: blur(8px) saturate(0.8);
	}

	/* Il libro 3D vola su tutta la finestra; il resto della scheda gli sta sopra, trasparente ai clic. */
	.flight {
		position: fixed;
		inset: 0;
		width: 100%;
		height: 100%;
		pointer-events: none;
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

	/* Quanto è larga la scheda, senza margini: su questo si misura il libro. */
	.measure {
		width: 100%;
		height: 0;
	}

	/* Un'ombra morbida sotto il libro, senza bordi: nasce quando si posa, mai prima a segnargli il posto. */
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

	/* In mano: la mano aperta invita a prenderlo, chiusa lo tiene. Il dito gira il libro, non la pagina. */
	.slot.three-d {
		touch-action: none;
		cursor: var(--cursor-grab);
	}

	.slot.three-d.gripped {
		cursor: var(--cursor-grabbing);
	}

	/* L'ombra di un libro in piedi: larga e bassa, ai suoi piedi. */
	.slot.three-d .shadow {
		inset: 94% 2% -8%;
	}

	/* In fondo, lontano dal libro; arriva quando si è posato. */
	.hint {
		position: fixed;
		right: 0;
		bottom: calc(clamp(12px, 4svh, 40px) + env(safe-area-inset-bottom));
		left: 0;
		margin: 0;
		font-size: calc(15px * var(--ui-scale));
		text-align: center;
		color: var(--md-on-surface);
		pointer-events: none;
		animation: hint-in 700ms 2s var(--md-ease-effects) backwards;
	}

	@keyframes hint-in {
		from {
			opacity: 0;
		}
	}

	/* Con il volo in 3D il dorso HTML e la sua ombra piatta restano solo a tenere il posto. */
	.slot.three-d :global(.flyer) {
		visibility: hidden;
	}

	/* Si chiude con Esc o con un clic fuori: il pulsante compare navigando da tastiera, e sempre dove si tocca. */
	.close {
		position: fixed;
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
