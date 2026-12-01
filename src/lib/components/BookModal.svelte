<!--
  È un <dialog> nativo aperto con showModal(): focus intrappolato e resto della pagina inerte
  li gestisce il browser. Esc e il clic fuori chiudono con l'animazione di ritorno.
-->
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
		/** Il libro lascia lo scaffale: da qui in poi lo disegna il volo. */
		ontakeoff: () => void;
		onclosed: () => void;
		/** Il libro accanto, già in vista sullo scaffale; null se non c'è. */
		neighbour: (by: 1 | -1) => Promise<OpenedBook | null>;
		/** Il libro accanto prende il posto di questo. */
		onpass: (next: OpenedBook) => void;
		/** Il libro di prima è tornato tra gli altri. */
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
	/** Il volo in 3D: c'è solo se anche lo scaffale è in 3D. */
	let flight: Flight3D | null = $state(null);
	/** Se il volo 3D non parte, vola il dorso HTML. */
	let flight3dFailed = $state(false);

	let closing = false;
	/** Il passaggio al libro accanto, e i libri che stanno ancora tornando. */
	let passing: Promise<void> | null = null;
	const returning: Promise<void>[] = [];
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

	/** Alto così quando è aperto (pose.ts): l'ombra gli sta sotto. */
	const openHeight = $derived(Math.min(bookHeight * 0.94, ((innerWidth.current ?? 1280) * 0.97) / 1.5));

	/** Le pagine girate, se il libro è aperto. */
	let page: number | null = $state(null);
	/** Il volo è finito: il libro è in mano. */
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

	/** Finché nessuno lo apre, ogni tanto la copertina si solleva e ricade: il libro si apre. */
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

	/** Verso il libro accanto, da tastiera. */
	const NEIGHBOURS: Record<string, 1 | -1> = { PageDown: 1, PageUp: -1 };

	const ARROWS: Record<string, readonly [number, number]> = {
		ArrowLeft: [-30, 0],
		ArrowRight: [30, 0],
		ArrowUp: [0, -24],
		ArrowDown: [0, 24]
	};

	/** Le frecce girano il libro, o le pagine se è aperto. Home lo rimette di tre quarti, o lo chiude. */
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

	/** Il libro accanto esce mentre questo rientra: la scheda resta aperta. */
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
			// Prima si vede lui allontanarsi, poi l'altro arrivare.
			await new Promise((done) => setTimeout(done, PASS_AFTER_MS));
		} else onreturned(from.id, from.source);
		page = null;
		onpass(next);
		await tick();
		await takeOff();
	}

	/** Il libro lascia lo scaffale e arriva in mano. */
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
		if (!parts) return;
		if (flight || !opened.shelf3d || flight3dFailed) await Promise.all([flyBack(parts), ...returning]);
		dialog?.close();
		onclosed();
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

	<!-- Le frecce della scheda fanno lo stesso: il trascinamento non è l'unico modo. -->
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
	.content.three-d {
		touch-action: none;
	}

	/* La mano solo sopra il libro, dove c'è davvero qualcosa da prendere. */
	.content.over {
		cursor: var(--cursor-grab);
	}

	.content.gripped {
		cursor: var(--cursor-grabbing);
	}

	/* L'ombra di un libro in piedi: larga e bassa, ai suoi piedi. */
	.slot.three-d .shadow {
		transition: inset 900ms var(--md-ease-effects);
		inset: 94% 2% -8%;
	}

	/* Aperto, l'ombra si allarga e si abbassa con lui. */
	.slot.three-d.open .shadow {
		inset: calc(50% + var(--reading) * 0.49) calc(50% - var(--reading) * 0.66)
			calc(50% - var(--reading) * 0.63);
	}

	/* Il libro si apre toccandolo: i comandi servono a chi usa la tastiera, e si vedono solo allora. */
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

	/* Con il volo in 3D il dorso HTML e la sua ombra piatta restano solo a tenere il posto. */
	.slot.three-d :global(.flyer) {
		visibility: hidden;
	}

	/* Si chiude con Esc o con un clic fuori: il pulsante compare navigando da tastiera, e sempre dove si tocca. */

	/* Sopra lo strato dei gesti: altrimenti il dito toccherebbe lui. */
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
