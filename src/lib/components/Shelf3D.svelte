<!--
  Strato 3D sopra lo scaffale. Three.js si carica solo dopo la prima visualizzazione:
  se WebGL o il modello non sono disponibili resta lo scaffale in CSS e `onready` non scatta.
-->
<script lang="ts">
	import { asset } from '$app/paths';
	import { report } from '#lib/report.ts';
	import { PLANK_EDGE } from '#lib/shelf3d/measures.ts';
	import type { ShelfItem } from '#lib/catalog/shelf.ts';
	import type { ShelfScene } from '#lib/shelf3d/scene.ts';

	interface Props {
		items: ShelfItem[];
		buttons: Record<string, HTMLElement | undefined>;
		onready: () => void;
	}

	let { items, buttons, onready }: Props = $props();

	let canvas: HTMLCanvasElement | undefined = $state();
	let scene: ShelfScene | null = $state(null);

	$effect(() => {
		const target = canvas;
		if (!target) return;
		let cancelled = false;
		let created: ShelfScene | null = null;
		import('#lib/shelf3d/scene.ts')
			.then(({ createShelfScene }) =>
				createShelfScene(target, asset('models/book-shelf.glb'), () => {
					if (!cancelled) onready();
				})
			)
			.then((ready) => {
				created = ready;
				if (cancelled) {
					ready.dispose();
					return;
				}
				scene = ready;
				// Al primo clic il volo è già pronto, modello compreso: niente attesa tra il clic e la partenza.
				void import('#lib/shelf3d/flight.ts').then(({ prepareFlight }) =>
					prepareFlight({ shelf: asset('models/book-shelf.glb'), hand: asset('models/book.glb') })
				);
			})
			.catch((error: unknown) => {
				report('scaffale 3D, resta quello in CSS', error);
				scene = null;
			});
		return () => {
			cancelled = true;
			created?.dispose();
		};
	});

	$effect(() => {
		scene?.setBooks(
			items.flatMap((item) => {
				const el = buttons[item.book.id];
				return el ? [{ item, el }] : [];
			})
		);
	});
</script>

<canvas
	bind:this={canvas}
	class="shelf-3d"
	data-part="layer"
	style:--plank-edge="{PLANK_EDGE}px"
	aria-hidden="true"
></canvas>

<style>
	.shelf-3d {
		position: absolute;
		inset: 0 0 var(--plank-edge);
		z-index: 1;
		width: 100%;
		height: calc(100% - var(--plank-edge));
		pointer-events: none;
		mask-image: var(--shelf-fade);
	}
</style>
