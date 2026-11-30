<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { LayoutProps } from '../../../src/routes/$types';
	import Layout from '../../../src/routes/+layout.svelte';

	let { children, ...props }: LayoutProps & { children: Snippet } = $props();
</script>

<Layout {...props}>{@render children()}</Layout>
