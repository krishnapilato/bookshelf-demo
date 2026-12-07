<script lang="ts">
	import '@fontsource-variable/roboto-flex/full.css';
	import '#lib/styles/material.css';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	/** Keeps the context menu only in text fields, where paste and spellcheck need it. */
	function blockMenu(event: MouseEvent): void {
		if (event.target instanceof Element && event.target.closest('input, textarea')) return;
		event.preventDefault();
	}
</script>

<svelte:document oncontextmenu={blockMenu} />

{@render children()}
