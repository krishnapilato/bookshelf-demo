<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { prefersReducedMotion } from 'svelte/motion';
	import { useEventListener, watch } from 'runed';
	import type { CaptionOf, OpenedBook, ShelfItem } from '#lib/catalog/shelf.ts';
	import type { Book as BookData } from '#lib/catalog/types.ts';
	import { leaveInTurn, visibleIn } from '#lib/motion/leave.ts';
	import { WheelGlide } from '#lib/motion/wheel-glide.ts';
	import { dropIn, nearestBook, places, rearrange } from '#lib/motion/shelf-moves.ts';
	import { NEARBY_PX } from '#lib/shelf3d/measures.ts';
	import { TEXT } from '#lib/text.ts';
	import Book from './Book.svelte';
	import Caption from './Caption.svelte';
	import Plank3D from './Plank3D.svelte';
	import Shelf3D from './Shelf3D.svelte';

	interface Props {
		items: ShelfItem[];
		/** Books are flying in: the shelf is in place but empty. */
		arriving: boolean;
		/** The 3D layer is held back during the transition. */
		flat: boolean;
		ondrawn: () => void;
		/** Books off the shelf; their slots stay empty. */
		away: readonly string[];
		/** A modal or menu is open: wheel and arrows must not scroll the shelf. */
		locked: boolean;
		onopen: (opened: OpenedBook) => void;
		onneedmore: () => void;
	}

	let { items, arriving, flat, ondrawn, away, locked, onopen, onneedmore }: Props = $props();

	/** Past this, the CSS fallback has already revealed the books; dropping them again would look worse. */
	const LATE_MS = 2600;
	const CAPTION_HALF_WIDTH = 190;
	const LOAD_AHEAD_PX = 600;
	const buttons: Record<string, HTMLElement | undefined> = $state({});
	let scroller: HTMLElement | undefined = $state();
	let row: HTMLElement | undefined = $state();
	let plank: HTMLElement | undefined = $state();
	let caption: CaptionOf | null = $state(null);
	let rendered3d = $state(false);
	let plank3d = $state(false);
	let view = $state({ width: 0, height: 0 });
	let layer: { prepare: (item: ShelfItem) => void } | undefined = $state();
	let captionTimer: ReturnType<typeof setTimeout> | undefined;
	/** Mounted mid-transition: books fly in instead of dropping. */
	const landing = untrack(() => arriving);

	$effect(() => {
		// Fade in place: moving it would make in-flight books look like they miss it.
		if (landing) plank?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 700, easing: 'ease-out' });
	});

	/** Spine positions before the latest items change, for FLIP animations. */
	let before = new Map<string, number>();

	const entries = (list: ShelfItem[]): [string, HTMLElement | undefined][] =>
		list.map(({ book }) => [book.id, buttons[book.id]]);

	$effect.pre(() => {
		const next = items;
		before = untrack(() => places(entries(next)));
	});

	/** Books wait out of view for the 3D layer, then drop. If it is late they drop in CSS and 3D takes over later. */
	const WAIT_FOR_3D_MS = 1300;
	let waiting = $state(!landing);
	let drop: (() => void) | undefined;

	async function firstShow(): Promise<void> {
		const late = performance.now() > LATE_MS;
		if (prefersReducedMotion.current || late) {
			waiting = false;
			return;
		}
		await new Promise<void>((done) => {
			drop = done;
			setTimeout(done, WAIT_FOR_3D_MS);
		});
		await fall();
	}

	async function fall(): Promise<void> {
		waiting = false;
		await tick();
		// The 3D layer animates its own drop.
		if (rendered3d || !scroller || prefersReducedMotion.current) return;
		scroller.dispatchEvent(new Event('shelf:moving', { bubbles: true }));
		await dropIn(
			items.flatMap(({ book }) => buttons[book.id] ?? []),
			scroller.getBoundingClientRect()
		);
	}

	/** First load or from empty: drop. Appended pages: nothing. New results: rearrange. */
	async function showBooks(previous: number | null, appended: boolean): Promise<void> {
		if (previous === null) return firstShow();
		if (appended) return;
		const old = before;
		await tick();
		if (previous === 0) return fall();
		const view = scroller?.getBoundingClientRect();
		if (view && !rendered3d && !prefersReducedMotion.current) await rearrange(entries(items), old, view);
	}

	export async function leave(): Promise<void> {
		if (!scroller || !plank) return;
		caption = null;
		const books = visibleIn(
			scroller,
			items.map(({ book }) => buttons[book.id]),
			// Include books just past the edge, which still show in 3D.
			NEARBY_PX
		);
		plank.dispatchEvent(new Event('shelf:moving', { bubbles: true }));
		await Promise.all([
			leaveInTurn(books, [{ opacity: 1 }, { opacity: 0, transform: 'translateY(56px)' }], 900, 550),
			leaveInTurn([plank], [{ opacity: 1 }, { opacity: 1, offset: 0.5 }, { opacity: 0 }], 1450, 0)
		]);
	}

	function loadMoreIfNearEnd(): void {
		if (!scroller) return;
		// Focus can scroll an overflow-y:hidden box vertically; keep the books on the plank.
		if (scroller.scrollTop !== 0) scroller.scrollTop = 0;
		const remaining = scroller.scrollWidth - scroller.scrollLeft - scroller.clientWidth;
		if (remaining < LOAD_AHEAD_PX) onneedmore();
	}

	watch(
		() => items.map((item) => item.book.id),
		(ids, previous) => {
			const appended =
				previous !== undefined && previous.length > 0 && previous.every((id, i) => ids[i] === id);
			if (previous !== undefined && !appended) {
				wheel.stop();
				pauseCaption();
				scroller?.scrollTo({ left: 0 });
			}
			if (previous === undefined && landing) {
				loadMoreIfNearEnd();
				return;
			}
			void showBooks(previous?.length ?? null, appended).then(() => {
				loadMoreIfNearEnd();
			});
		}
	);

	useEventListener(
		() => scroller,
		'scroll',
		() => {
			pauseCaption();
			loadMoreIfNearEnd();
		},
		{ passive: true }
	);

	/** The book just returned from the modal gets focus back, but no caption or tilt until the user moves. */
	let returningId: string | null = $state(null);
	/** After a return, no book tilts until the pointer really moves; otherwise the neighbour under it would jump. */
	let settling = $state(false);

	function opening({ book, spine }: ShelfItem): OpenedBook | null {
		const source = buttons[book.id];
		if (!source || !scroller) return null;
		wheel.stop();
		scroller.scrollTop = 0;
		returningId = book.id;
		settling = true;
		clearTimeout(captionTimer);
		caption = null;
		return {
			book,
			spine,
			source,
			shelfFontSize: parseFloat(getComputedStyle(scroller).fontSize),
			shelf3d: rendered3d,
			tilted: rendered3d && source.matches(':hover, :focus-visible')
		};
	}

	function open(item: ShelfItem): void {
		const opened = opening(item);
		if (opened) onopen(opened);
	}

	/** Scrolls a book into view and prepares it to leave (shared link or adjacent book). */
	export async function bring(id: string): Promise<OpenedBook | null> {
		const item = items.find(({ book }) => book.id === id);
		const button = buttons[id];
		if (!item || !button || !scroller) return null;
		const view = scroller.getBoundingClientRect();
		const rect = button.getBoundingClientRect();
		if (rect.left < view.left + rect.width || rect.right > view.right - rect.width) {
			scroller.scrollLeft += rect.left + rect.width / 2 - (view.left + view.width / 2);
			// Let the 3D layer redraw at the new scroll position.
			await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
		}
		return opening(item);
	}

	export async function openById(id: string): Promise<boolean> {
		const opened = await bring(id);
		if (opened) onopen(opened);
		return opened !== null;
	}

	/** Books slide under the pointer while scrolling, so the caption waits for the scroll to settle. */
	let scrolling: ReturnType<typeof setTimeout> | undefined;

	function pauseCaption(): void {
		clearTimeout(scrolling);
		if (caption?.visible) caption = { ...caption, visible: false };
		scrolling = setTimeout(() => {
			scrolling = undefined;
			// Snap so the first visible book sits fully inside the plank.
			if (scroller && !locked) wheel.glideTo(nearestBook(scroller, entries(items)));
			const under = items.find(({ book }) => buttons[book.id]?.matches(':hover, :focus-visible'));
			if (under && !settling) showCaption(under.book);
		}, 150);
	}

	function showCaption(book: BookData): void {
		clearTimeout(captionTimer);
		if (scrolling !== undefined) return;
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

	const wheel = new WheelGlide(() => scroller);

	function scrollWithWheel(event: WheelEvent, stopAtEdges: boolean): void {
		if (!locked) wheel.roll(event, stopAtEdges);
	}

	useEventListener(
		() => scroller,
		'wheel',
		(event) => {
			scrollWithWheel(event, true);
		},
		{ passive: false }
	);
	// The first real pointer move after the return ends `settling`, wherever it happens; moves made while the
	// modal is still open do not count.
	useEventListener(
		() => window,
		'pointermove',
		(event) => {
			if (!settling || away.length > 0 || (event.movementX === 0 && event.movementY === 0)) return;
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

<section
	class="shelf"
	data-part="shelf"
	aria-label={TEXT.shelf}
	bind:clientHeight={view.height}
	bind:clientWidth={view.width}
	style:--shelf-height={view.height}
	style:--shelf-view="{view.width}px"
>
	<div class="scroller" bind:this={scroller}>
		<div class="row" bind:this={row}>
			<Caption of={caption} hidden={away.length > 0} />

			<div class="books" data-part="books" class:in-3d={rendered3d} class:arriving class:waiting>
				{#each items as { book, spine } (book.id)}
					<Book
						as="button"
						class={['on-shelf', { away: away.includes(book.id) }]}
						{book}
						{spine}
						bind:ref={buttons[book.id]}
						data-spine={book.id}
						data-returning={settling && !away.includes(book.id) ? '' : undefined}
						aria-label="{book.title}, {book.author}"
						onclick={() => {
							open({ book, spine });
						}}
						onpointerdown={() => layer?.prepare({ book, spine })}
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
							// Focus restored by the modal is not user intent.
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
			bind:this={layer}
			{items}
			{buttons}
			waiting={() => waiting}
			onready={() => {
				rendered3d = true;
				drop?.();
				ondrawn();
			}}
		/>
	{/if}

	<div class="plank" class:in-3d={plank3d} data-part="plank" bind:this={plank} aria-hidden="true">
		<Plank3D
			ondrawn={() => {
				plank3d = true;
			}}
		/>
		<div class="plank-top"></div>
		<div class="plank-front"></div>
		<div class="plank-shadow"></div>
	</div>
</section>

<style>
	.shelf {
		/* Bottom strip outside the 3D layer. */
		--plank-edge: 34px;
		--layer-height: calc(var(--shelf-height) - 34);

		position: relative;
		margin: clamp(0px, 3vh - 16px, 24px) auto 0;
		width: var(--shelf-width);
	}

	/* Above the canvas: the (transparent in 3D) buttons still take clicks, hover and focus. */
	.scroller {
		position: relative;
		z-index: 2;
		overflow: auto hidden;
		scrollbar-width: none;
		mask-image: var(--shelf-cut);
		overscroll-behavior-x: contain;

		/* Spines are sized in em: this is the shelf's scale. */
		font-size: var(--shelf-em);

		/* Room for the caption, which the scroller would otherwise clip. */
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

		/* Keeps the plank still when the shelf is empty. */
		min-height: 30em;
		margin: 0 auto;
		padding: 0 calc(var(--shelf-view) * 0.0172 + 11px);

		/* Viewed from slightly above, showing the page edges and side. */
		perspective: 900px;
		perspective-origin: 50% -90%;
	}

	/* Hidden until they drop; revealed by CSS alone if the script never runs the drop. */
	@media (scripting: enabled) and (prefers-reduced-motion: no-preference) {
		.books.waiting :global(.on-shelf) {
			clip-path: inset(50%);
			animation: show-anyway 0s 2.6s forwards;
		}
	}

	@keyframes show-anyway {
		to {
			clip-path: none;
		}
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

	/* Book depth: page edges on top, cover board on the side. */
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

	/* The canvas draws the books in 3D; buttons keep only the focus ring. Skipping their layout makes opening cheap. */
	.books.in-3d :global(.on-shelf) {
		content-visibility: hidden;
		background: none;
		box-shadow: none;
	}

	.books.in-3d :global(.on-shelf:hover),
	.books.in-3d :global(.on-shelf:focus-visible) {
		transform: none;
		box-shadow: none;
	}

	.plank {
		position: relative;
		z-index: 0;
		margin-top: -8px;
	}

	/* Painted fallback plank (blender/wood.py) until the 3D one draws. The texture is unrolled: top is its middle band. */
	.plank-top {
		height: 24px;
		background:
			linear-gradient(180deg, rgb(40 24 8 / 46%), rgb(40 24 8 / 14%) 40%, transparent),
			url('../shelf3d/wood/oak.webp') center 72% / 1716px 120px;
		clip-path: polygon(1.7% 0, 98.3% 0, 100% 100%, 0 100%);
	}

	.plank-front {
		height: 32px;
		border-radius: 1px 1px 3px 3px;
		background:
			linear-gradient(180deg, rgb(255 250 238 / 40%) 0 1px, transparent 4px 60%, rgb(45 28 12 / 26%)),
			url('../shelf3d/wood/oak.webp') center bottom / 1716px 250px;
	}

	.plank-top,
	.plank-front {
		transition: opacity 0.15s 0.45s;
	}

	.plank.in-3d > :is(.plank-top, .plank-front) {
		opacity: 0;
	}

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

	/* Small phones: drop the caption room so the search stays on screen. */
	@media (width <= 560px) and (height < 700px) {
		.shelf {
			--plank-edge: 0px;
			--layer-height: var(--shelf-height);
		}

		.scroller {
			padding-top: 32px;
		}

		.plank-shadow {
			height: 16px;
		}
	}

	/* Landscape phones: no caption, all height to the books. */
	@media (height <= 500px) {
		.shelf {
			--plank-edge: 0px;
			--layer-height: var(--shelf-height);
		}

		.scroller {
			padding-top: 40px;
		}

		.plank-shadow {
			height: 10px;
		}
	}

	/* Keep horizontal swipes on the shelf, away from browser gestures. */
	@media (hover: none) {
		.scroller {
			padding-top: 56px;
			touch-action: pan-x pinch-zoom;
		}
	}
</style>
