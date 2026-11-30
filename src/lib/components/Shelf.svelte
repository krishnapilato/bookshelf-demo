<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { prefersReducedMotion } from 'svelte/motion';
	import { useEventListener, watch } from 'runed';
	import type { OpenedBook, ShelfItem } from '#lib/catalog/shelf.ts';
	import type { Book as BookData } from '#lib/catalog/types.ts';
	import { leaveInTurn, visibleIn } from '#lib/motion/leave.ts';
	import { EASE_OUT } from '#lib/motion/timing.ts';
	import { NEARBY_PX } from '#lib/shelf3d/measures.ts';
	import Book from './Book.svelte';
	import Shelf3D from './Shelf3D.svelte';

	interface Props {
		items: ShelfItem[];
		/** I libri stanno arrivando in volo: lo scaffale è al suo posto, ma vuoto. */
		arriving: boolean;
		/** Durante il volo lo strato 3D aspetta. */
		flat: boolean;
		/** Lo scaffale in 3D si è disegnato. */
		ondrawn: () => void;
		/** Libro aperto nella modale: sullo scaffale resta il suo posto vuoto. */
		openId: string | null;
		/** Con modale o menu aperti la rotella e le frecce non muovono lo scaffale. */
		locked: boolean;
		onopen: (opened: OpenedBook) => void;
		/** Lo scaffale è quasi finito: è il momento di caricare altri libri. */
		onneedmore: () => void;
	}

	let { items, arriving, flat, ondrawn, openId, locked, onopen, onneedmore }: Props = $props();

	const CAPTION_HALF_WIDTH = 190;
	const LOAD_AHEAD_PX = 600;
	const buttons: Record<string, HTMLElement | undefined> = $state({});
	let scroller: HTMLElement | undefined = $state();
	let row: HTMLElement | undefined = $state();
	let plank: HTMLElement | undefined = $state();
	let caption: { x: number; book: BookData; visible: boolean } | null = $state(null);
	let rendered3d = $state(false);
	let captionTimer: ReturnType<typeof setTimeout> | undefined;
	/** Nato durante un passaggio: i libri arrivano volando, non salgono. */
	const landing = untrack(() => arriving);

	$effect(() => {
		// Compare dove resterà: se si muovesse, i libri già in volo sembrerebbero mancarlo.
		if (landing) plank?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 700, easing: 'ease-out' });
	});

	/** Dov'erano i dorsi prima che i libri cambiassero. */
	let before = new Map<string, number>();

	$effect.pre(() => {
		const next = items;
		before = untrack(
			() =>
				new Map(
					next.flatMap(({ book }): [string, number][] => {
						const button = buttons[book.id];
						return button?.isConnected ? [[book.id, button.getBoundingClientRect().left]] : [];
					})
				)
		);
	});

	/** Una ricerca sposta i libri: chi resta scorre al suo posto nuovo, chi arriva entra dal bordo, in fila. */
	async function rearrange(): Promise<void> {
		const old = before;
		await tick();
		const view = scroller?.getBoundingClientRect();
		if (!view || prefersReducedMotion.current) return;
		let entering = 0;
		const moving: Promise<unknown>[] = [];
		for (const { book } of items) {
			const button = buttons[book.id];
			const to = button?.getBoundingClientRect();
			if (!button || !to || to.left > view.right + NEARBY_PX) continue;
			const was = old.get(book.id);
			const from = was ?? Math.max(view.right, to.left) + 60;
			const delay = was === undefined ? 120 + entering++ * 22 : 0;
			if (Math.abs(from - to.left) < 1) continue;
			const animation = button.animate(
				[{ transform: `translateX(${String(from - to.left)}px)` }, { transform: 'none' }],
				{ duration: 900, delay, easing: 'cubic-bezier(.3,.05,.15,1)', fill: 'backwards' }
			);
			moving.push(animation.finished.catch(() => undefined));
		}
		await Promise.all(moving);
	}

	/** La prima volta, o dal vuoto, i libri salgono; quelli caricati scorrendo salgono in coda; una ricerca li sposta. */
	function showBooks(previous: number | null, appended: boolean): Promise<void> {
		if (previous === null) return riseBooks(120, 0);
		if (appended) return riseBooks(0, previous);
		return previous === 0 ? riseBooks(0, 0) : rearrange();
	}

	/** I dorsi salgono uno dopo l'altro; `from` salta quelli già sullo scaffale. */
	async function riseBooks(delay: number, from: number): Promise<void> {
		await tick();
		const rising: Promise<unknown>[] = [];
		for (const [index, { book }] of items.slice(from).entries()) {
			const animation = buttons[book.id]?.animate(
				[
					{ opacity: 0, transform: 'translateY(48px)' },
					{ opacity: 1, transform: 'none' }
				],
				{ duration: 800, delay: delay + index * 26, easing: EASE_OUT, fill: 'backwards' }
			);
			// Un'animazione annullata (un'altra ricerca) conta come finita.
			if (animation) rising.push(animation.finished.catch(() => undefined));
		}
		await Promise.all(rising);
	}

	/** Verso l'elenco lo scaffale si smonta: i libri calano uno dopo l'altro e il ripiano svanisce. */
	export async function leave(): Promise<void> {
		if (!scroller || !plank) return;
		caption = null;
		const books = visibleIn(
			scroller,
			items.map(({ book }) => buttons[book.id]),
			// Anche quelli appena oltre il bordo, che in 3D sporgono nello scaffale.
			NEARBY_PX
		);
		plank.dispatchEvent(new Event('dorso:leave', { bubbles: true }));
		await Promise.all([
			leaveInTurn(books, [{ opacity: 1 }, { opacity: 0, transform: 'translateY(56px)' }], 900, 550),
			leaveInTurn([plank], [{ opacity: 1 }, { opacity: 1, offset: 0.5 }, { opacity: 0 }], 1450, 0)
		]);
	}

	function loadMoreIfNearEnd(): void {
		if (!scroller) return;
		// Il focus può far scorrere anche overflow-y:hidden durante l'entrata dei libri.
		// Manteniamo l'appoggio sulla mensola, senza interferire con lo scroll orizzontale.
		if (scroller.scrollTop !== 0) scroller.scrollTop = 0;
		const remaining = scroller.scrollWidth - scroller.scrollLeft - scroller.clientWidth;
		if (remaining < LOAD_AHEAD_PX) onneedmore();
	}

	watch(
		() => items.map((item) => item.book.id),
		(ids, previous) => {
			const appended =
				previous !== undefined && previous.length > 0 && previous.every((id, i) => ids[i] === id);
			if (previous !== undefined && !appended) scroller?.scrollTo({ left: 0 });
			if (previous === undefined && landing) {
				loadMoreIfNearEnd();
				return;
			}
			void showBooks(previous?.length ?? null, appended).then(() => {
				loadMoreIfNearEnd();
			});
		}
	);

	useEventListener(() => scroller, 'scroll', loadMoreIfNearEnd, { passive: true });

	/**
	 * Il libro appena rientrato dalla scheda: riceve il focus per chi usa la tastiera,
	 * ma senza etichetta né piega finché non ci si torna sopra o ci si sposta.
	 */
	let returningId: string | null = $state(null);
	/**
	 * Dopo il rientro nessun libro si piega finché il puntatore non si muove davvero: chiudendo la scheda con
	 * un clic, il puntatore resta sopra un vicino, che altrimenti scatterebbe verso chi guarda all'atterraggio.
	 */
	let settling = $state(false);

	function open(book: BookData, spine: ShelfItem['spine']): void {
		const source = buttons[book.id];
		if (!source || !scroller) return;
		scroller.scrollTop = 0;
		returningId = book.id;
		settling = true;
		clearTimeout(captionTimer);
		caption = null;
		onopen({
			book,
			spine,
			source,
			shelfFontSize: parseFloat(getComputedStyle(scroller).fontSize),
			shelf3d: rendered3d,
			tilted: rendered3d && source.matches(':hover, :focus-visible')
		});
	}

	/** Apre un libro dal suo codice, portandolo in vista: un link condiviso, o il libro accanto. */
	export async function openById(id: string): Promise<boolean> {
		const item = items.find(({ book }) => book.id === id);
		const button = buttons[id];
		if (!item || !button || !scroller) return false;
		const view = scroller.getBoundingClientRect();
		const rect = button.getBoundingClientRect();
		if (rect.left < view.left + rect.width || rect.right > view.right - rect.width) {
			scroller.scrollLeft += rect.left + rect.width / 2 - (view.left + view.width / 2);
			// Un fotogramma, perché lo scaffale si ridisegni dove è arrivato.
			await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
		}
		open(item.book, item.spine);
		return true;
	}

	function showCaption(book: BookData): void {
		clearTimeout(captionTimer);
		const button = buttons[book.id];
		if (!button || !row || !scroller) return;
		const rect = button.getBoundingClientRect();
		const center = rect.left + rect.width / 2 - row.getBoundingClientRect().left;
		const min = scroller.scrollLeft + CAPTION_HALF_WIDTH;
		const max = scroller.scrollLeft + scroller.clientWidth - CAPTION_HALF_WIDTH;
		caption = { x: Math.round(Math.max(min, Math.min(max, center))), book, visible: true };
	}

	function hideCaption(): void {
		clearTimeout(captionTimer);
		captionTimer = setTimeout(() => {
			if (caption) caption = { ...caption, visible: false };
		}, 140);
	}

	/** La rotella verticale scorre lo scaffale in orizzontale. */
	function scrollWithWheel(event: WheelEvent, stopAtEdges: boolean): void {
		if (!scroller || locked) return;
		const max = scroller.scrollWidth - scroller.clientWidth;
		const { deltaX, deltaY } = event;
		if (max <= 0 || Math.abs(deltaY) <= Math.abs(deltaX)) return;
		const atEdge = (deltaY < 0 && scroller.scrollLeft <= 0) || (deltaY > 0 && scroller.scrollLeft >= max - 1);
		if (stopAtEdges && atEdge) return;
		event.preventDefault();
		scroller.scrollLeft += deltaY;
	}

	useEventListener(
		() => scroller,
		'wheel',
		(event) => {
			scrollWithWheel(event, true);
		},
		{ passive: false }
	);
	// La pausa finisce al primo movimento vero dopo il rientro, ovunque sia il puntatore: anche tra due libri o
	// sul ripiano. Il movimento fatto a scheda aperta, per andare a chiuderla, non conta.
	useEventListener(
		() => window,
		'pointermove',
		(event) => {
			if (!settling || openId !== null || (event.movementX === 0 && event.movementY === 0)) return;
			settling = false;
			returningId = null;
		}
	);
	useEventListener(
		() => window,
		'wheel',
		(event) => {
			if (!scroller?.contains(event.target as Node)) scrollWithWheel(event, false);
		},
		{ passive: false }
	);

	function scrollWithArrows(event: KeyboardEvent): void {
		const direction = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
		const typing = document.activeElement instanceof HTMLInputElement;
		if (!direction || locked || typing || !scroller) return;
		scroller.scrollBy({ left: direction * scroller.clientWidth * 0.5, behavior: 'smooth' });
	}
</script>

<svelte:window onkeydown={scrollWithArrows} />

<section class="shelf" data-part="shelf" aria-label="Scaffale">
	<div class="scroller" bind:this={scroller}>
		<div class="row" bind:this={row}>
			<div
				class="caption"
				class:visible={caption?.visible && !openId}
				style:left="{caption?.x ?? 0}px"
				aria-hidden="true"
			>
				{#if caption}
					<span class="caption-title">{caption.book.title}</span>
					<span class="caption-meta">{caption.book.author}</span>
				{/if}
			</div>

			<div class="books" data-part="books" class:in-3d={rendered3d} class:arriving>
				{#each items as { book, spine } (book.id)}
					<Book
						as="button"
						class={['on-shelf', { away: openId === book.id }]}
						{book}
						{spine}
						bind:ref={buttons[book.id]}
						data-spine={book.id}
						data-returning={settling && openId !== book.id ? '' : undefined}
						aria-label="{book.title}, {book.author}"
						onclick={() => {
							open(book, spine);
						}}
						onmouseenter={() => {
							if (!settling) showCaption(book);
						}}
						onpointermove={(event: PointerEvent) => {
							if (!settling || (event.movementX === 0 && event.movementY === 0)) return;
							settling = false;
							returningId = null;
							showCaption(book);
						}}
						onfocus={() => {
							// Il focus che la scheda restituisce al libro rientrato non è un'intenzione di chi guarda.
							if (settling && returningId === book.id) return;
							settling = false;
							returningId = null;
							showCaption(book);
						}}
						onmouseleave={hideCaption}
						onblur={hideCaption}
					/>
				{/each}
			</div>
		</div>
	</div>

	{#if !flat}
		<Shelf3D
			{items}
			{buttons}
			onready={() => {
				rendered3d = true;
				ondrawn();
			}}
		/>
	{/if}

	<div class="plank" data-part="plank" bind:this={plank} aria-hidden="true">
		<div class="plank-top"></div>
		<div class="plank-front"></div>
		<div class="plank-shadow"></div>
	</div>
</section>

<style>
	.shelf {
		position: relative;
		margin: clamp(0px, 3vh - 16px, 24px) auto 0;
		width: var(--shelf-width);
	}

	/* Sopra il canvas 3D: i bottoni (trasparenti in 3D) ricevono clic, hover e focus. */
	.scroller {
		position: relative;
		z-index: 2;
		overflow: auto hidden;
		scrollbar-width: none;
		mask-image: var(--shelf-fade);
		overscroll-behavior-x: contain;

		/* Tutti i dorsi sono misurati in em: questa font-size è la scala dello scaffale. */
		font-size: var(--shelf-em);

		/* Lo spazio dell'etichetta, tutta dentro: lo scaffale taglia ciò che sporge. */
		padding: 112px 0 0;
	}

	.row {
		position: relative;
		width: max-content;
		min-width: 100%;
	}

	.books {
		position: relative;
		z-index: 1;
		display: flex;
		align-items: flex-end;
		width: max-content;

		/* Anche senza libri lo scaffale resta alto uguale: il ripiano non si sposta. */
		min-height: 30em;
		margin: 0 auto;
		padding: 0 2em;

		/* Guardiamo lo scaffale da un po' più in alto: si vedono il taglio delle pagine e il fianco. */
		perspective: 900px;
		perspective-origin: 50% -90%;
	}

	.books.arriving {
		opacity: 0;
	}

	.books :global(.on-shelf) {
		--depth: 2.2em;

		flex: none;
		transform-style: preserve-3d;
		box-shadow: 0.2em 0 0.6em -0.25em rgb(40 25 10 / 22%);
		transition:
			transform 0.6s var(--md-ease-effects),
			box-shadow 0.6s var(--md-ease-effects),
			opacity 0.5s ease;
	}

	/* Spessore del libro: il taglio delle pagine (sopra) e il piatto della copertina (fianco). */
	.books :global(.on-shelf)::before {
		content: '';
		position: absolute;
		inset: 0 0 auto;
		height: var(--depth);
		background: repeating-linear-gradient(
			90deg,
			oklch(95% 0.012 85deg) 0 0.14em,
			oklch(86% 0.02 80deg) 0.14em 0.2em
		);
		transform: rotateX(-90deg);
		transform-origin: top;
	}

	.books :global(.on-shelf)::after {
		content: '';
		position: absolute;
		inset: 0 0 0 auto;
		width: var(--depth);
		background: color-mix(in oklch, var(--background) 72%, #000);
		transform: rotateY(-90deg);
		transform-origin: right;
	}

	.books :global(.on-shelf.away) {
		visibility: hidden;
	}

	.books :global(.on-shelf:is(:hover, :focus-visible):not([data-returning])) {
		transform: translateY(-1.4em) rotateY(14deg);
		box-shadow: 0.3em 1.2em 1.8em -0.8em rgb(40 25 10 / 30%);
	}

	/* Con lo scaffale 3D attivo i libri li disegna il canvas: dei bottoni resta solo il contorno di focus. */
	.books.in-3d :global(.on-shelf) {
		background: none;
		box-shadow: none;
	}

	.books.in-3d :global(.on-shelf > *),
	.books.in-3d :global(.on-shelf)::before,
	.books.in-3d :global(.on-shelf)::after {
		visibility: hidden;
	}

	.books.in-3d :global(.on-shelf:hover),
	.books.in-3d :global(.on-shelf:focus-visible) {
		transform: none;
		box-shadow: none;
	}

	/*
	 * Il "rich tooltip" di Material: un riquadro arrotondato e appena sollevato, senza punta, come nelle app
	 * di Google. Compare sopra il libro piegato e lo segue scivolando da un dorso all'altro.
	 */
	.caption {
		position: absolute;
		top: -104px;
		z-index: 3;
		display: flex;
		flex-direction: column;
		gap: 2px;
		align-items: center;
		padding: 10px 18px 12px;
		border-radius: var(--md-shape-s);
		font-size: calc(17px * var(--ui-scale));
		line-height: 1.3;
		white-space: nowrap;
		background: var(--md-surface-container);
		box-shadow: var(--md-elevation-2);
		pointer-events: none;
		opacity: 0;
		transform: translate(-50%, 8px) scale(0.96);
		transform-origin: bottom center;
		transition:
			opacity var(--md-duration-state) var(--md-ease-effects),
			transform var(--md-duration-effects) var(--md-spring-spatial),
			left var(--md-duration-effects) var(--md-ease-effects);
	}

	.caption.visible {
		opacity: 1;
		transform: translate(-50%, 0);
	}

	.caption-title {
		font-weight: 600;
	}

	.caption-meta {
		font-size: 0.82em;
		color: var(--md-on-surface-variant);
	}

	.plank {
		position: relative;
		z-index: 0;
		margin-top: -8px;
	}

	/*
	 * Una tavola di frassino massiccio (blender/wood.py), larga quanto lo scaffale: nodi e segni d'uso restano al loro
	 * posto. Il piano si allarga verso chi guarda e sotto i libri si scurisce; lo spigolo, smussato, prende la luce.
	 */
	.plank-top {
		height: 24px;
		background:
			linear-gradient(180deg, rgb(40 24 8 / 50%), rgb(40 24 8 / 22%) 34%, rgb(40 24 8 / 4%) 62%, transparent),
			linear-gradient(90deg, rgb(40 24 8 / 16%), transparent 7% 93%, rgb(40 24 8 / 16%)),
			url('../shelf3d/wood/wood-top.webp') center / max(100%, 900px) 100%;
		clip-path: polygon(1.7% 0, 98.3% 0, 100% 100%, 0 100%);
	}

	.plank-front {
		position: relative;
		height: 32px;
		border-radius: 1px 1px 3px 3px;
		background:
			linear-gradient(
				180deg,
				rgb(255 250 238 / 78%) 0 1px,
				rgb(255 248 232 / 34%) 2px,
				transparent 5px 58%,
				rgb(45 28 12 / 18%) 84%,
				rgb(45 28 12 / 46%)
			),
			linear-gradient(90deg, rgb(40 24 8 / 22%), transparent 5% 95%, rgb(40 24 8 / 22%)),
			url('../shelf3d/wood/wood-front.webp') center / max(100%, 900px) 100%;
	}

	/* L'ombra sulla parete: stretta e scura dove la tavola tocca, larga e chiara più in basso. */
	.plank-shadow {
		height: 56px;
		margin: 0 1.2%;
		background:
			linear-gradient(180deg, rgb(28 39 51 / 24%), rgb(28 39 51 / 0%) 9px) no-repeat,
			radial-gradient(
				ellipse 50% 100% at 50% 0,
				rgb(28 39 51 / 24%),
				rgb(28 39 51 / 7%) 46%,
				rgb(28 39 51 / 0%) 74%
			);
	}

	/* Telefono piccolo: via lo spazio dell'etichetta, perché la ricerca resti tutta nello schermo. */
	@media (width <= 560px) and (height < 700px) {
		.scroller {
			padding-top: 32px;
		}

		.caption {
			display: none;
		}

		.plank-shadow {
			height: 16px;
		}
	}

	/* Telefono in orizzontale: niente etichetta (con il dito non c'è passaggio), tutta l'altezza ai libri. */
	@media (height <= 500px) {
		.scroller {
			padding-top: 40px;
		}

		.caption {
			display: none;
		}

		.plank-shadow {
			height: 10px;
		}
	}

	/* Con il dito si scorre: il gesto orizzontale resta allo scaffale, senza inneschi del browser. */
	@media (hover: none) {
		.scroller {
			padding-top: 56px;
			touch-action: pan-x pinch-zoom;
		}

		.caption {
			display: none;
		}
	}
</style>
