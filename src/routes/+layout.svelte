<script lang="ts">
	// Roboto Flex con tutti gli assi.
	import '@fontsource-variable/roboto-flex/full.css';
	import '#lib/styles/material.css';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	/** Niente menu del tasto destro, tranne nei campi: lì serve per incollare e correggere. */
	function blockMenu(event: MouseEvent): void {
		if (event.target instanceof Element && event.target.closest('input, textarea')) return;
		event.preventDefault();
	}
</script>

<svelte:document oncontextmenu={blockMenu} />

{@render children()}
