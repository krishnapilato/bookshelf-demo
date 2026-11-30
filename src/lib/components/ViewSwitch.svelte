<!--
  Un'icona sola, dentro la barra di ricerca accanto ai filtri: porta all'altra vista e si trasforma nella
  prossima. È un link, perché la vista sta nell'URL come ricerca e filtri.
-->
<script lang="ts">
	import { resolve } from '$app/paths';
	import Shelf from '~icons/material-symbols/shelves-outline-rounded';
	import List from '~icons/material-symbols/view-list-outline-rounded';
	import { writeCriteria, type Criteria } from '#lib/catalog/criteria.ts';

	interface Props {
		criteria: Criteria;
		/** Il clic semplice passa di qui, per animare il cambio; con Ctrl o da tasto centrale resta un link. */
		onswitch: () => void;
	}

	let { criteria, onswitch }: Props = $props();

	const list = $derived(criteria.view === 'list');
	const label = $derived(list ? 'Mostra lo scaffale' : 'Mostra come elenco');
	const href = $derived.by(() => {
		const params = writeCriteria({ ...criteria, view: list ? 'shelf' : 'list' }).toString();
		return params ? resolve(`/?${params}`) : resolve('/');
	});
</script>

<a
	{href}
	class="icon-btn"
	class:list
	aria-label={label}
	title={label}
	onclick={(event: MouseEvent) => {
		if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
		event.preventDefault();
		onswitch();
	}}
>
	<span class="to-list"><List aria-hidden="true" /></span>
	<span class="to-shelf"><Shelf aria-hidden="true" /></span>
</a>

<style>
	span {
		display: flex;
		grid-area: 1 / 1;
		transition:
			opacity var(--md-duration-effects) var(--md-ease-effects),
			transform var(--md-duration-spatial) var(--md-spring-spatial);
	}

	.icon-btn :global(svg) {
		width: 24px;
		height: 24px;
	}

	@media (width <= 560px) and (height > 500px) {
		.icon-btn {
			background: var(--md-surface-container-high);
		}
	}

	.to-shelf {
		opacity: 0;
		transform: rotate(-90deg) scale(0.4);
	}

	.list .to-shelf {
		opacity: 1;
		transform: none;
	}

	.list .to-list {
		opacity: 0;
		transform: rotate(90deg) scale(0.4);
	}
</style>
