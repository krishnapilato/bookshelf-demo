<!--
  Il dorso di un libro. Lo usano sia lo scaffale (come <button>) sia la modale (come <div> che vola e ruota).
  Le misure sono in em: la grandezza la decide la font-size del contenitore.
-->
<script lang="ts">
	import type { HTMLAttributes } from 'svelte/elements';
	import type { Book } from '#lib/catalog/types.ts';
	import type { Spine } from '#lib/catalog/spine.ts';

	interface Props extends HTMLAttributes<HTMLElement> {
		book: Book;
		spine: Spine;
		as?: 'button' | 'div';
		ref?: HTMLElement | undefined;
	}

	let { book, spine, as = 'div', ref = $bindable(), class: className, style, ...rest }: Props = $props();
</script>

<svelte:element
	this={as}
	bind:this={ref}
	type={as === 'button' ? 'button' : undefined}
	class={['book', className]}
	{style}
	style:--width="{spine.width}em"
	style:--height="{spine.height}em"
	style:--background={spine.background}
	style:--foreground={spine.foreground}
	style:--accent={spine.accent}
	style:--ribbon={spine.ribbon}
	style:--band-width="{spine.bandWidth}em"
	style:--title-size="{spine.titleSize}em"
	style:--title-indent="{spine.titleIndent}em"
	style:--title-lines={spine.titleLines}
	style:--author-size="{spine.author.size}em"
	{...rest}
>
	{#if book.dueBack}
		<span class="ribbon"></span>
	{/if}
	<span class="label">
		<span class="band"></span>
		<span class="title">{book.title}</span>
		<span class="author">
			{#each spine.author.lines as line, index (index)}<span>{line}</span>{/each}
		</span>
		<span class="rule" class:visible={spine.showRule}></span>
	</span>
</svelte:element>

<style>
	.book {
		display: block;
		position: relative;
		width: var(--width);
		height: var(--height);
		padding: 0;
		border: 0;
		border-radius: 0;
		font-family: var(--md-font);
		font-size: inherit;
		color: var(--foreground);
		background-color: var(--background);
		background-image: linear-gradient(
			90deg,
			rgb(0 0 0 / 12%) 0%,
			rgb(255 255 255 / 9%) 12%,
			rgb(255 255 255 / 0%) 38%,
			rgb(0 0 0 / 0%) 70%,
			rgb(0 0 0 / 12%) 100%
		);
	}

	button.book {
		cursor: var(--cursor-grab);
	}

	/* Il nastrino segnalibro: il libro è in prestito. */
	.ribbon {
		position: absolute;
		top: -1.5em;
		left: 50%;
		margin-left: -0.55em;
		width: 1.1em;
		height: 3.4em;
		background: var(--ribbon);
		clip-path: polygon(0 0, 100% 0, 100% 100%, 50% 80%, 0 100%);
	}

	/* Il testo corre lungo il dorso: lo giriamo di -90°. */
	.label {
		position: absolute;
		left: 50%;
		top: 50%;
		width: var(--height);
		height: var(--width);
		transform: translate(-50%, -50%) rotate(-90deg);
		display: flex;
		align-items: center;
		gap: 0.9em;
		padding-right: 1.2em;
		overflow: hidden;
	}

	.band {
		flex: none;
		align-self: stretch;
		width: var(--band-width);
		background: var(--accent);
	}

	.title {
		flex: 1 1 auto;
		min-width: 0;
		padding-left: var(--title-indent);
		font-size: var(--title-size);
		line-clamp: var(--title-lines);
		-webkit-line-clamp: var(--title-lines);
		font-weight: 600;
		letter-spacing: -0.01em;
		line-height: 1.04;
		text-align: left;
		text-overflow: ellipsis;
		display: -webkit-box;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}

	.author {
		display: flex;
		flex: none;
		flex-direction: column;
		padding-right: 0.1em;
		font-size: var(--author-size);
		font-weight: 500;
		line-height: 1.12;
		letter-spacing: 0.07em;
		white-space: nowrap;
	}

	.rule {
		flex: none;
		width: 2px;
		align-self: stretch;
		margin: 0.8em 0;
		background: var(--accent);
		opacity: 0;
	}

	.rule.visible {
		opacity: 1;
	}
</style>
