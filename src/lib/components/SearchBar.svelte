<!-- La barra di ricerca a pillola di Google, con il filtro dentro a destra e il conteggio dei risultati sotto. -->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import Search from '~icons/material-symbols/search-rounded';

	interface Props {
		value: string;
		resultText: string;
		/** Il menu filtri, mostrato a destra dentro il campo. */
		filter?: Snippet;
	}

	let { value = $bindable(), resultText, filter }: Props = $props();

	/** Il testo fisso del campo: è anche l'etichetta che leggono gli screen reader. */
	const LABEL = 'Cerca per titolo o autore';

	let sideWidth = $state(0);
</script>

<div class="search enter">
	<!-- Il testo si ferma prima del menu filtri, qualunque sia la sua larghezza (cambia con i filtri attivi). -->
	<label class="field" style:--side-space={sideWidth > 0 ? `${sideWidth + 20}px` : undefined}>
		<span class="icon" aria-hidden="true">
			<Search />
		</span>
		<input
			type="search"
			name="q"
			bind:value
			aria-label={LABEL}
			placeholder={LABEL}
			autocomplete="off"
			spellcheck="false"
			maxlength="80"
		/>
		{#if filter}
			<span class="side" bind:clientWidth={sideWidth}>
				<span class="divider" aria-hidden="true"></span>
				{@render filter()}
			</span>
		{/if}
	</label>
	<p class="result" aria-live="polite">{resultText}</p>
</div>

<style>
	.search {
		position: relative;
		z-index: 10;
		box-sizing: border-box;
		width: 100%;
		max-width: 760px;
		margin: 0 auto;
		padding: 0 24px;
		display: flex;
		flex-direction: column;
		align-items: center;
	}

	.field {
		position: relative;
		display: block;
		width: 100%;
	}

	.icon {
		position: absolute;
		top: 50%;
		left: 24px;
		display: flex;
		color: var(--md-on-surface-variant);
		transform: translateY(-50%);
		pointer-events: none;
	}

	.icon :global(svg) {
		width: 24px;
		height: 24px;
	}

	/* Grigio azzurrino a riposo; al focus diventa bianca e si solleva, come in Drive. */
	input {
		box-sizing: border-box;
		width: 100%;
		height: 64px;
		padding: 0 var(--side-space, min(200px, 34%)) 0 64px;
		border: 0;
		border-radius: var(--md-shape-full);
		font-size: calc(18px * var(--ui-scale));
		font-weight: 400;
		color: var(--md-on-surface);
		background: var(--md-surface-container-high);
		outline: none;
		transition:
			background-color var(--md-duration-effects) var(--md-ease-effects),
			box-shadow var(--md-duration-effects) var(--md-ease-effects);
	}

	input:hover {
		background: var(--md-surface-container-highest);
	}

	input:focus {
		background: var(--md-surface-container-lowest);
		box-shadow: var(--md-elevation-2);
	}

	input::placeholder {
		color: var(--md-on-surface-variant);
	}

	input::-webkit-search-cancel-button {
		display: none;
	}

	.side {
		position: absolute;
		top: 50%;
		right: 12px;
		display: flex;
		gap: 8px;
		align-items: center;
		transform: translateY(-50%);
	}

	.divider {
		width: 1px;
		height: 28px;
		background: var(--md-outline-variant);
	}

	.result {
		margin: 16px 0 0;
		min-height: 1.5em;
		text-align: center;
		text-wrap: balance;
		font-size: calc(16px * var(--ui-scale));
		color: var(--md-on-surface-variant);
	}

	/*
	 * Telefono: il campo è tutto per scrivere, e i comandi scendono in una riga loro, grandi quanto un dito.
	 * Il carattere resta da 16 px: più piccolo, iOS ingrandisce la pagina appena si tocca il campo.
	 */
	@media (width <= 560px) and (height > 500px) {
		.search {
			padding: 0 16px;
		}

		.icon {
			top: 28px;
			left: 20px;
		}

		input {
			height: 56px;
			padding: 0 20px 0 56px;
			font-size: 16px;
		}

		.side {
			position: static;
			justify-content: space-between;
			margin-top: 8px;
			transform: none;
		}

		.divider {
			display: none;
		}

		.result {
			margin-top: 8px;
		}
	}

	@media (height <= 500px) {
		.search {
			padding: 0 16px;
		}

		input {
			height: 48px;
			font-size: 16px;
		}

		/* Resta per chi ascolta la pagina; a vista lo spazio serve ai libri. */
		.result {
			position: absolute;
			width: 1px;
			height: 1px;
			margin: 0;
			overflow: hidden;
			clip-path: inset(50%);
		}
	}
</style>
