<!--
  Il menu Material dei filtri: prima il filtro, poi il valore. I due pannelli scorrono
  di lato e il menu cambia altezza con la molla dell'app.
-->
<script lang="ts">
	import { tick } from 'svelte';
	import { onClickOutside, watch } from 'runed';
	import { innerWidth } from 'svelte/reactivity/window';
	import Down from '~icons/material-symbols/arrow-drop-down-rounded';
	import Back from '~icons/material-symbols/arrow-back-rounded';
	import Next from '~icons/material-symbols/chevron-right-rounded';
	import Tune from '~icons/material-symbols/tune-rounded';
	import {
		activeFilterLabels,
		ALL,
		FILTER_KEYS,
		FILTERS,
		LETTERS,
		noFilters,
		type FilterKey,
		type Filters
	} from '#lib/catalog/filters.ts';
	import { TEXT } from '#lib/text.ts';
	import FilterOption from './FilterOption.svelte';
	import { genreFamilies } from '#lib/catalog/genres.ts';

	interface Props {
		filters: Filters;
		open: boolean;
		/** Iniziali dei cognomi presenti in catalogo: le altre lettere sono spente. */
		letters: string[];
		/** I generi presenti in catalogo: gli altri si vedono, ma spenti. */
		genres: string[];
		onchange: (filters: Filters) => void;
	}

	let { filters, open = $bindable(), letters, genres, onchange }: Props = $props();

	/** Oltre questo numero di voci il menu non cresce più: si scorre. */
	const MAX_ROWS = 8;

	const MENU_WIDTH = 272;
	const ROW_HEIGHT = 52;
	const FILTER_ROW_HEIGHT = 60;
	const FAMILY_HEIGHT = 40;
	const LETTER_GRID_HEIGHT = 248;

	let box: HTMLElement | undefined = $state();
	let openKey: FilterKey | null = $state(null);
	/** Il pannello dei valori: scorre per conto suo, e si riapre sempre dall'inizio. */
	let values: HTMLElement | undefined = $state();
	let track: HTMLElement | undefined = $state();
	/** Resta valorizzato mentre il pannello scorre indietro, così non si svuota a metà animazione. */
	let shownKey: FilterKey = $state('genre');
	let opensBeside = $state(true);

	const families = $derived(genreFamilies(genres));
	const active = $derived(activeFilterLabels(filters));
	/** Per chi usa un lettore di schermo: quali filtri sono attivi. A vista c'è sempre e solo il nome del menu. */
	const label = $derived(active.length === 0 ? TEXT.filters.none : active.join(' · '));
	const menuHeight = $derived.by(() => {
		if (!openKey) return 18 + FILTER_KEYS.length * FILTER_ROW_HEIGHT + (active.length > 0 ? 56 : 0);
		if (shownKey === 'letter') return 72 + ROW_HEIGHT + LETTER_GRID_HEIGHT;
		if (shownKey === 'genre') return 72 + MAX_ROWS * ROW_HEIGHT;
		return 72 + FILTERS[shownKey].options.length * ROW_HEIGHT;
	});

	watch(
		() => innerWidth.current,
		(width = 0) => {
			if (box) opensBeside = width - box.getBoundingClientRect().right >= MENU_WIDTH + 40;
		}
	);

	onClickOutside(
		() => box,
		() => {
			open = false;
		}
	);

	/**
	 * Si riapre sempre dal primo livello: il menu ci torna mentre è ancora chiuso e invisibile, senza
	 * animazione, e solo dopo compare. Così non si vede mai scorrere indietro dal sottomenu.
	 */
	async function toggle(): Promise<void> {
		if (!open) {
			openKey = null;
			await tick();
			// Il browser deve registrare il primo livello prima dell'apertura, o anima i due passaggi insieme.
			track?.getBoundingClientRect();
		}
		open = !open;
	}

	function showOptions(key: FilterKey): void {
		values?.scrollTo({ top: 0 });
		openKey = key;
		shownKey = key;
	}

	function apply(next: Filters): void {
		onchange(next);
		openKey = null;
		open = false;
	}
</script>

{#snippet choice(option: string, available: boolean)}
	<FilterOption
		{option}
		{available}
		selected={filters[shownKey] === option}
		onchoose={() => {
			apply({ ...filters, [shownKey]: option });
		}}
	/>
{/snippet}

<span class="box" bind:this={box}>
	<button
		type="button"
		class="trigger"
		onclick={() => void toggle()}
		aria-haspopup="menu"
		aria-expanded={open}
		aria-label="{TEXT.filters.name}: {label}"
	>
		<!-- L'icona compare sul telefono, dove i comandi stanno sotto il campo. -->
		<Tune class="trigger-icon" aria-hidden="true" />
		<span class="trigger-label">{TEXT.filters.name}</span>
		{#if active.length > 0}<span class="badge" aria-hidden="true">{active.length}</span>{/if}
		<span class="chevron" class:flipped={open}>
			{#if opensBeside}
				<Next aria-hidden="true" />
			{:else}
				<Down aria-hidden="true" />
			{/if}
		</span>
	</button>

	<span
		class="menu"
		class:open
		class:below={!opensBeside}
		role="menu"
		aria-label={TEXT.filters.name}
		style:height="{menuHeight}px"
		style:--family-height="{FAMILY_HEIGHT}px"
		inert={!open}
	>
		<span class="track" class:showing-options={openKey !== null} bind:this={track}>
			<span class="pane">
				{#each FILTER_KEYS as key (key)}
					<button
						type="button"
						role="menuitem"
						class="item"
						onclick={() => {
							showOptions(key);
						}}
					>
						<span class="item-text">
							<span class="item-label">{FILTERS[key].title}</span>
							<span class="item-value" class:set={filters[key] !== ALL}>{filters[key]}</span>
						</span>
						<Next aria-hidden="true" />
					</button>
				{/each}
				{#if active.length > 0}
					<button
						type="button"
						class="reset"
						onclick={() => {
							apply(noFilters());
						}}
					>
						{TEXT.filters.reset}
					</button>
				{/if}
			</span>

			<span class="pane" bind:this={values}>
				<button
					type="button"
					class="back"
					onclick={() => {
						openKey = null;
					}}
				>
					<Back aria-hidden="true" />
					{FILTERS[shownKey].title}
				</button>
				{#if shownKey === 'letter'}
					<FilterOption
						option={TEXT.filters.allLetters}
						selected={filters.letter === ALL}
						onchoose={() => {
							apply({ ...filters, letter: ALL });
						}}
					/>
					<span class="letters">
						{#each LETTERS as letter (letter)}
							<button
								type="button"
								role="menuitemradio"
								aria-checked={filters.letter === letter}
								aria-label={TEXT.filters.surnamesIn(letter)}
								class="letter"
								class:selected={filters.letter === letter}
								disabled={!letters.includes(letter)}
								onclick={() => {
									apply({ ...filters, letter });
								}}
							>
								{letter}
							</button>
						{/each}
					</span>
				{:else if shownKey === 'genre'}
					{@render choice(ALL, true)}
					{#each families as family (family.name)}
						<span class="family" aria-hidden="true">{family.name}</span>
						{#each family.genres as genre (genre)}
							{@render choice(genre, genres.includes(genre))}
						{/each}
					{/each}
				{:else}
					{#each FILTERS[shownKey].options as option (option)}
						{@render choice(option, true)}
					{/each}
				{/if}
			</span>
		</span>
	</span>
</span>

<style>
	.box {
		position: relative;
		display: flex;
		align-items: center;
	}

	.trigger {
		position: relative;
		display: flex;
		gap: 4px;
		align-items: center;
		min-height: 48px;
		max-width: 220px;
		padding: 0 8px 0 16px;
		overflow: hidden;
		border: 0;
		border-radius: var(--md-shape-full);
		font-size: calc(16px * var(--ui-scale));
		font-weight: 600;
		white-space: nowrap;
		color: var(--md-on-surface);
		background: transparent;
		cursor: pointer;
		transition: background-color var(--md-duration-state) var(--md-ease-effects);
	}

	.trigger:hover,
	.trigger[aria-expanded='true'] {
		background: color-mix(in srgb, var(--md-on-surface) 8%, transparent);
	}

	.trigger-label {
		flex: 0 1 auto;
		min-width: 0;
		padding-right: 0.15em;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.trigger :global(.trigger-icon) {
		display: none;
		flex: none;
		width: 24px;
		height: 24px;
	}

	.badge {
		display: grid;
		place-items: center;
		min-width: 18px;
		height: 18px;
		padding: 0 5px;
		box-sizing: border-box;
		border-radius: var(--md-shape-full);
		font-size: 11px;
		font-weight: 700;
		color: var(--md-on-primary);
		background: var(--md-primary);
	}

	/* Sul telefono i comandi hanno una riga loro: l'icona e la parola, in una pillola da toccare. */
	@media (width <= 560px) and (height > 500px) {
		.trigger {
			gap: 8px;
			padding: 0 12px 0 16px;
			background: var(--md-surface-container-high);
		}

		.trigger :global(.trigger-icon) {
			display: block;
		}
	}

	.chevron {
		display: flex;
		flex: none;
		color: var(--md-on-surface-variant);
		transition: transform var(--md-duration-spatial) var(--md-spring-spatial);
	}

	.chevron :global(svg) {
		width: 24px;
		height: 24px;
	}

	.chevron.flipped {
		transform: rotate(180deg);
	}

	.menu {
		position: absolute;
		top: -12px;
		left: calc(100% + 24px);
		z-index: 20;
		width: 272px;
		max-height: calc(100svh - 96px);
		overflow: clip;
		border-radius: var(--md-shape-m);
		background: var(--glass);
		backdrop-filter: blur(20px) saturate(1.5);
		box-shadow: var(--md-elevation-2);
		visibility: hidden;
		opacity: 0;
		transform: translateX(-8px) scale(0.97);
		transform-origin: left top;
		transition:
			opacity var(--md-duration-effects) var(--md-ease-effects),
			transform var(--md-duration-spatial) var(--md-spring-spatial),
			height var(--md-duration-spatial) var(--md-spring-spatial),
			visibility 0s linear var(--md-duration-effects);
	}

	.menu.below {
		top: calc(100% + 18px);
		right: -12px;
		left: auto;
		max-height: calc(100svh - 190px);
		transform: translateY(-8px) scale(0.97);
		transform-origin: right top;
	}

	.menu.open {
		visibility: visible;
		opacity: 1;
		transform: none;
		transition-delay: 0s;
	}

	.track {
		display: flex;
		width: 200%;
		height: 100%;
		transition: transform var(--md-duration-spatial) var(--md-spring-spatial);
	}

	.track.showing-options {
		transform: translateX(-50%);
	}

	/* Da chiuso niente altezza né scorrimento animati: il ritorno al primo livello resta invisibile. */
	.menu:not(.open) {
		transition-property: opacity, transform, visibility;
	}

	.menu:not(.open) .track {
		transition: none;
	}

	/* Ogni pannello è alto quanto il menu e scorre per conto suo: i generi sono molti, i filtri tre. */
	.pane {
		display: flex;
		flex-direction: column;
		width: 50%;
		height: 100%;
		padding: 8px 0;
		box-sizing: border-box;
		overflow: hidden auto;
		overscroll-behavior: contain;
		scrollbar-width: thin;
		scrollbar-color: var(--md-outline-variant) transparent;
	}

	.pane > * {
		flex: none;
	}

	@media (height <= 500px) {
		.menu.below {
			max-height: calc(100svh - 90px);
		}
	}

	.item,
	.back,
	.reset {
		position: relative;
		display: flex;
		align-items: center;
		padding: 0 20px;
		border: 0;
		text-align: left;
		color: var(--md-on-surface);
		background: transparent;
		cursor: pointer;
		transition: background-color var(--md-duration-state) var(--md-ease-effects);
	}

	.item :global(svg),
	.back :global(svg) {
		flex: none;
		width: 20px;
		height: 20px;
		color: var(--md-on-surface-variant);
	}

	.item {
		gap: 16px;
		min-height: 60px;
		font-size: calc(17px * var(--ui-scale));
	}

	.item-text {
		display: flex;
		flex: 1;
		flex-direction: column;
		line-height: 1.25;
	}

	.item-label {
		font-weight: 600;
	}

	.item-value {
		font-size: 0.82em;
		color: var(--md-on-surface-variant);
	}

	.item-value.set {
		color: var(--md-primary);
	}

	.reset {
		min-height: 52px;
		margin-top: 4px;
		border-top: 1px solid var(--md-outline-variant);
		font-size: calc(16px * var(--ui-scale));
		font-weight: 600;
		color: var(--md-primary);
	}

	.back {
		position: sticky;
		top: -8px;
		z-index: 1;
		gap: 10px;
		min-height: 52px;
		border-bottom: 1px solid var(--md-outline-variant);
		font-size: calc(16px * var(--ui-scale));
		font-weight: 600;
		color: var(--md-on-surface-variant);
	}

	.family {
		display: flex;
		align-items: end;
		height: var(--family-height);
		padding: 0 20px 4px;
		box-sizing: border-box;
		font-size: calc(14px * var(--ui-scale));
		font-weight: 600;
		color: var(--md-primary);
	}

	.letters {
		display: grid;
		grid-template-columns: repeat(6, 1fr);
		gap: 4px;
		padding: 8px 14px 12px;
	}

	.letter {
		height: 44px;
		padding: 0;
		border: 0;
		border-radius: var(--md-shape-full);
		font-size: calc(17px * var(--ui-scale));
		font-weight: 600;
		color: var(--md-on-surface);
		background: transparent;
		cursor: pointer;
		transition:
			background-color var(--md-duration-state) var(--md-ease-effects),
			border-radius var(--md-duration-spatial) var(--md-spring-spatial);
	}

	.letter:disabled {
		color: color-mix(in srgb, var(--md-on-surface) 38%, transparent);
		cursor: default;
	}

	.item:hover,
	.letter:not(:disabled, .selected):hover,
	.reset:hover {
		background: color-mix(in srgb, var(--md-on-surface) 8%, transparent);
	}

	.letter.selected {
		border-radius: var(--md-shape-s);
		color: var(--md-on-primary);
		background: var(--md-primary);
	}

	.back,
	.back:hover {
		background: var(--md-surface-container);
	}

	.back:hover {
		color: var(--md-on-surface);
	}
</style>
