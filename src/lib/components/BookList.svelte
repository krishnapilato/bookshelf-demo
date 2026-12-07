<!-- The shelf's books as a read-only list. -->
<script lang="ts">
	import { untrack } from 'svelte';
	import { useEventListener, watch } from 'runed';
	import type { ShelfItem } from '#lib/catalog/shelf.ts';
	import { leaveInTurn, visibleIn } from '#lib/motion/leave.ts';
	import { TEXT } from '#lib/text.ts';
	import Book from './Book.svelte';

	interface Props {
		items: ShelfItem[];
		/** Books are flying in: rows stay hidden until each one lands. */
		arriving: boolean;
		onneedmore: () => void;
	}

	let { items, arriving, onneedmore }: Props = $props();

	const LOAD_AHEAD_PX = 600;
	const ENTERING = 12;
	/** Mounted mid-transition: skip the first-load entrance. */
	const landed = untrack(() => arriving);
	let scroller: HTMLElement | undefined = $state();

	export async function leave(): Promise<void> {
		if (!scroller) return;
		const rows = visibleIn(scroller, scroller.querySelectorAll('li'));
		await leaveInTurn(rows, [{ opacity: 1 }, { opacity: 0, transform: 'translateY(-24px)' }], 750, 400);
	}

	function loadMoreIfNearEnd(): void {
		if (!scroller) return;
		const remaining = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight;
		if (remaining < LOAD_AHEAD_PX) onneedmore();
	}

	watch(
		() => items.map((item) => item.book.id),
		(ids, previous) => {
			const appended =
				previous !== undefined && previous.length > 0 && previous.every((id, i) => ids[i] === id);
			if (previous !== undefined && !appended) scroller?.scrollTo({ top: 0 });
			loadMoreIfNearEnd();
		}
	);

	useEventListener(() => scroller, 'scroll', loadMoreIfNearEnd, { passive: true });
</script>

<section class="list" aria-label={TEXT.list}>
	<!-- Nothing inside is focusable, so the list itself takes focus for keyboard scrolling. -->
	<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
	<div
		class="scroller"
		data-part="list"
		role="group"
		aria-label={TEXT.books}
		tabindex="0"
		bind:this={scroller}
	>
		{#if items.length > 0}
			<ul class:arriving>
				{#each items as item, index (item.book.id)}
					<li
						data-part="row"
						class:enter={!landed && index < ENTERING}
						style:--i={index < ENTERING ? index : undefined}
					>
						<span class="place" aria-hidden="true">
							<Book book={item.book} spine={item.spine} class="mini" data-spine={item.book.id} />
						</span>
						<span class="text">
							<span class="title">{item.book.title}</span>
							<span class="author">{item.book.author}</span>
						</span>
						{#if item.book.year}<span class="year">{item.book.year}</span>{/if}
					</li>
				{/each}
			</ul>
		{/if}
	</div>
</section>

<style>
	.list {
		display: flex;
		flex: 1;
		box-sizing: border-box;
		width: 100%;
		max-width: 760px;
		min-height: 0;
		margin: 8px auto 0;
		padding: 0 24px;
	}

	.scroller {
		flex: 1;
		min-height: 0;
		overflow: hidden auto;
		overscroll-behavior-y: contain;
		border-radius: var(--md-shape-l) var(--md-shape-l) 0 0;
	}

	ul {
		display: flex;
		flex-direction: column;
		gap: 4px;
		margin: 0;
		padding: 4px 4px 24px;
		list-style: none;
	}

	li.enter {
		animation: row-in 1100ms cubic-bezier(0.2, 0.6, 0.2, 1) backwards;
		animation-delay: calc(var(--i, 0) * 60ms);
	}

	@keyframes row-in {
		from {
			opacity: 0;
			transform: translateY(28px);
		}
	}

	li {
		display: flex;
		gap: 20px;
		align-items: center;
		min-height: 80px;
		box-sizing: border-box;
		padding: 10px 20px;
		border-radius: var(--md-shape-m);
		background: var(--md-surface-container-lowest);
	}

	.arriving li {
		visibility: hidden;
	}

	/* Fixed width keeps titles aligned whatever the spine thickness. */
	.place {
		display: grid;
		flex: none;
		place-items: center;
		width: 14px;
		font-size: 2px;
	}

	.place :global(.mini) {
		overflow: hidden;
		border-radius: 1px;
	}

	/* Unreadable at this size; skipping layout is cheaper. */
	.place :global(.mini .label) {
		display: none;
	}

	.text {
		display: flex;
		flex: 1;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
	}

	.title {
		font-size: calc(18px * var(--ui-scale));
		font-weight: 600;
		line-height: 1.3;
		overflow-wrap: anywhere;
	}

	.author,
	.year {
		font-size: calc(16px * var(--ui-scale));
		color: var(--md-on-surface-variant);
	}

	.year {
		flex: none;
		font-variant-numeric: tabular-nums;
	}

	@media (width <= 560px) {
		.list {
			padding: 0 8px;
		}

		li {
			gap: 14px;
			padding: 10px 14px;
		}
	}
</style>
