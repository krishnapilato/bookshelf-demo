<script lang="ts">
	import type { ComponentProps } from 'svelte';
	import Page from '../../../src/routes/+page.svelte';

	let props: ComponentProps<typeof Page> = $props();
</script>

<Page {...props} />
