<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { prefersReducedMotion } from 'svelte/motion';
	import { goto } from '$app/navigation';
	import { asset, resolve } from '$app/paths';
	import { Debounced, watch } from 'runed';
	import { hasCriteria, writeCriteria, type Criteria } from '#lib/catalog/criteria.ts';
	import type { Filters } from '#lib/catalog/filters.ts';
	import { LIBRARY } from '#lib/catalog/format.ts';
	import type { OpenedBook } from '#lib/catalog/shelf.ts';
	import type { ViewFlight } from '#lib/motion/view-switch.ts';
	import { spineFor } from '#lib/catalog/spine.ts';
	import { nextPage } from '#lib/catalog/next-page.ts';
	import type { Book } from '#lib/catalog/types.ts';
	import SearchBar from '#lib/components/SearchBar.svelte';
	import FilterMenu from '#lib/components/FilterMenu.svelte';
	import Shelf from '#lib/components/Shelf.svelte';
	import BookList from '#lib/components/BookList.svelte';
	import { report } from '#lib/report.ts';
	import ViewSwitch from '#lib/components/ViewSwitch.svelte';
	import BookModal from '#lib/components/BookModal.svelte';
	import Footer from '#lib/components/Footer.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const count = new Intl.NumberFormat('it-IT');

	let search = $state(untrack(() => data.criteria.query));
	let menuOpen = $state(false);
	let opened: OpenedBook | null = $state(null);
	/** Il libro aperto ha lasciato lo scaffale: fino ad allora resta al suo posto. */
	let flying = $state(false);
	/** I libri sullo scaffale: la pagina dal server più quelli caricati scorrendo. */
	let loaded: Book[] = $derived(data.books);
	let loading = false;
	let top: HTMLElement | undefined = $state();
	/** Le due viste sanno smontarsi; a schermo ce n'è una sola. */
	let view: { leave: () => Promise<void> } | undefined = $state();
	let switching = false;
	/** Un clic arrivato a volo in corso: vale, appena i libri sono posati. */
	let switchAgain = false;
	/** Il palcoscenico del passaggio tra le due viste. */
	let stage: HTMLCanvasElement | undefined = $state();
	/**
	 * A che punto è il passaggio: con i libri in volo la vista d'arrivo è vuota e ferma; poi, atterrati, si disegna
	 * sotto di loro; infine è lei.
	 */
	let arrival: 'none' | 'flying' | 'landed' = $state('none');
	let shelfDrawn: (() => void) | undefined;

	const list = $derived(data.criteria.view === 'list');
	const items = $derived(loaded.map((book) => ({ book, spine: spineFor(book) })));
	const resultText = $derived.by(() => {
		if (data.total === null) {
			return loaded.length > 0
				? 'Gli ultimi libri arrivati in biblioteca.'
				: 'Lo scaffale si sta riempiendo: torna presto.';
		}
		if (data.total === 0) return 'Nessun libro trovato. Chiedi al banco: lo cerchiamo per te.';
		if (data.total === 1) return '1 libro trovato.';
		const scroll = list ? 'scorri' : 'scorri lo scaffale';
		const more = loaded.length < data.total ? ` — ${scroll} per vederli tutti.` : '.';
		return `${count.format(data.total)} libri trovati${more}`;
	});

	/** Ricerca e filtri finiscono nell'URL; il server risponde con lo scaffale giusto. */
	async function show(criteria: Criteria): Promise<void> {
		const params = writeCriteria(criteria).toString();
		await goto(params ? resolve(`/?${params}`) : resolve('/'), { replace: true, reset: false });
	}

	/** Il volo dei libri da una vista all'altra; null se qui non si può fare (niente WebGL, meno movimento). */
	async function prepareFlight(): Promise<ViewFlight | null> {
		if (prefersReducedMotion.current || !stage) return null;
		try {
			const { startViewSwitch } = await import('#lib/motion/view-switch.ts');
			return await startViewSwitch(stage, asset('models/book-shelf.glb'), items, list ? 'list' : 'shelf');
		} catch (error) {
			report('volo tra scaffale ed elenco, il cambio è semplice', error);
			return null;
		}
	}

	/** Senza volo la vista di prima si smonta e basta; con meno movimento, nemmeno quello. */
	function plainLeave(): Pick<ViewFlight, 'lift'> {
		return { lift: () => (prefersReducedMotion.current ? undefined : view?.leave()) ?? Promise.resolve() };
	}

	/** Scaffale ed elenco sono gli stessi libri: i già caricati restano, e ognuno va al suo posto. */
	async function switchView(): Promise<void> {
		if (opened) return;
		if (switching) {
			switchAgain = !switchAgain;
			return;
		}
		switching = true;
		menuOpen = false;
		const kept = loaded;
		const flight = await prepareFlight();
		try {
			await (flight ?? plainLeave()).lift();
			const before = top?.getBoundingClientRect().top ?? 0;
			if (flight) arrival = 'flying';
			await show({ ...data.criteria, view: list ? 'shelf' : 'list' });
			loaded = kept;
			await tick();
			glideFrom(before);
			if (flight) await landBooks(flight);
		} catch (error) {
			flight?.abort();
			throw error;
		} finally {
			arrival = 'none';
			switching = false;
		}
		if (switchAgain) {
			switchAgain = false;
			await switchView();
		}
	}

	async function landBooks(flight: ViewFlight): Promise<void> {
		await flight.land();
		if (!list) {
			// Lo scaffale in 3D si prepara solo ora, sotto i libri già fermi: durante il volo farebbe scattare.
			const drawn = new Promise<void>((done) => {
				shelfDrawn = done;
				setTimeout(done, 2500);
			});
			arrival = 'landed';
			await drawn;
		}
		arrival = 'none';
		await tick();
		await flight.release();
	}

	/** La barra di ricerca va al suo nuovo posto scivolando, senza salti. */
	function glideFrom(before: number): void {
		if (!top || prefersReducedMotion.current) return;
		const moved = before - top.getBoundingClientRect().top;
		if (moved === 0) return;
		top.animate([{ transform: `translateY(${String(moved)}px)` }, { transform: 'none' }], {
			duration: 1000,
			easing: 'cubic-bezier(.4,0,.2,1)'
		});
	}

	const typed = new Debounced(() => search.trim(), 300);
	watch(
		() => typed.current,
		(query) => {
			if (query !== data.criteria.query) void show({ ...data.criteria, query });
		},
		{ lazy: true }
	);

	async function loadMore(): Promise<void> {
		const { criteria, total } = data;
		if (loading || total === null || !hasCriteria(criteria) || loaded.length >= total) return;
		loading = true;
		try {
			const page = await nextPage(criteria, loaded.length);
			if (criteria !== data.criteria) return;
			const known = new Set(loaded.map((book) => book.id));
			loaded = [...loaded, ...page.books.filter((book) => !known.has(book.id))];
		} finally {
			loading = false;
		}
	}

	async function closeBook(): Promise<void> {
		const source = opened?.source;
		opened = null;
		flying = false;
		await tick();
		source?.focus({ preventScroll: true });
		// Il canvas del volo è appena sparito: ridisegna lo scaffale nello stesso paint,
		// senza aspettare il rAF del MutationObserver e lasciare un fotogramma vuoto.
		source?.dispatchEvent(new Event('dorso:book-return', { bubbles: true }));
	}
</script>

<svelte:head>
	<title>Catalogo — {LIBRARY.name}</title>
	<meta name="description" content="Cerca un libro sugli scaffali della {LIBRARY.name}." />
</svelte:head>

<svelte:window
	onkeydown={(event: KeyboardEvent) => {
		if (event.key === 'Escape') menuOpen = false;
	}}
/>

<div class="page">
	<main class:list>
		<h1 class="sr-only">Catalogo della {LIBRARY.name}</h1>

		<div class="top" bind:this={top}>
			<SearchBar bind:value={search} {resultText}>
				{#snippet filter()}
					<ViewSwitch criteria={data.criteria} onswitch={() => void switchView()} />
					<FilterMenu
						filters={data.criteria.filters}
						bind:open={menuOpen}
						letters={data.letters}
						genres={data.genres}
						onchange={(filters: Filters) => {
							void show({ ...data.criteria, query: search.trim(), filters });
						}}
					/>
				{/snippet}
			</SearchBar>
		</div>

		{#if list}
			<BookList bind:this={view} {items} arriving={arrival !== 'none'} onneedmore={() => void loadMore()} />
		{:else}
			<Shelf
				bind:this={view}
				{items}
				arriving={arrival !== 'none'}
				flat={arrival === 'flying'}
				ondrawn={() => shelfDrawn?.()}
				openId={flying ? (opened?.book.id ?? null) : null}
				locked={opened !== null || menuOpen || arrival !== 'none'}
				onopen={(book) => {
					opened ??= book;
				}}
				onneedmore={() => void loadMore()}
			/>
		{/if}
	</main>

	<Footer />
</div>

<canvas class="stage" bind:this={stage} aria-hidden="true"></canvas>

{#if opened}
	<BookModal
		{opened}
		ontakeoff={() => {
			flying = true;
		}}
		onclosed={() => void closeBook()}
	/>
{/if}

<style>
	.page {
		display: flex;
		flex-direction: column;
		box-sizing: border-box;
		height: 100dvh;
		padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom)
			env(safe-area-inset-left);
		overflow: hidden;
		font-family: var(--md-font);
		font-size: calc(18px * var(--ui-scale));
		line-height: 1.5;
		color: var(--md-on-surface);
		background: var(--md-surface);
	}

	main {
		display: flex;
		flex: 1 1 auto;
		flex-direction: column;
		justify-content: center;
		min-height: 0;
		padding: clamp(12px, 4svh, 64px) 0 0;
	}

	/* Sopra tutto, trasparente ai clic; si vede solo mentre i libri passano da una vista all'altra. */
	.stage {
		position: fixed;
		inset: 0;
		z-index: 5;
		width: 100%;
		height: 100%;
		pointer-events: none;
		visibility: hidden;
		mask-image: linear-gradient(
			90deg,
			transparent var(--cut, 0),
			#000 calc(var(--cut, 0px) + var(--soft, 0px)),
			#000 calc(100% - var(--cut, 0px) - var(--soft, 0px)),
			transparent calc(100% - var(--cut, 0px))
		);
	}

	/* Il menu dei filtri si apre sopra lo scaffale. */
	.top {
		position: relative;
		z-index: 10;
	}

	main.list {
		justify-content: flex-start;
	}

	/* Telefono in orizzontale: la ricerca in alto, e lo scaffale prende tutto il resto. */
	@media (height <= 500px) {
		main {
			justify-content: flex-start;
			padding-top: 8px;
		}
	}
</style>
