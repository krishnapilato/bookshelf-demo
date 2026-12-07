<!-- Toggles shelf/list. A real link, since the view lives in the URL. -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import listIcon from './icons/list.webp?url';
	import shelfIcon from './icons/shelf.webp?url';
	import { writeCriteria, type Criteria } from '#lib/catalog/criteria.ts';

	import { TEXT } from '#lib/text.ts';

	interface Props {
		criteria: Criteria;
		/** Plain clicks animate; modified clicks fall through to the link. */
		onswitch: () => void;
	}

	let { criteria, onswitch }: Props = $props();

	const list = $derived(criteria.view === 'list');
	const label = $derived(list ? TEXT.showShelf : TEXT.showList);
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
	<span class="to-list"><img src={listIcon} alt="" /></span>
	<span class="to-shelf"><img src={shelfIcon} alt="" /></span>
</a>

<style>
	span {
		display: flex;
		grid-area: 1 / 1;
		transition:
			opacity var(--md-duration-effects) var(--md-ease-effects),
			transform var(--md-duration-spatial) var(--md-spring-spatial);
	}

	/* Rendered objects (blender/icons.py), so the icon itself lifts on hover. */
	img {
		width: 36px;
		height: 36px;
		filter: drop-shadow(0 1.5px 1.5px rgb(24 34 52 / 32%));
		transition: transform var(--md-duration-effects) var(--md-spring-spatial);
		pointer-events: none;
	}

	.icon-btn::before {
		display: none;
	}

	.icon-btn:hover img {
		transform: translateY(-1.5px) scale(1.06);
	}

	.icon-btn:active img {
		transform: translateY(1px) scale(0.95);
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
