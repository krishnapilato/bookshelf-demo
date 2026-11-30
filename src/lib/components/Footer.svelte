<script lang="ts">
	import { version } from '../../../package.json';
	import { LIBRARY } from '#lib/catalog/format.ts';
</script>

<footer>
	<span class="contacts">
		<span>
			<a
				href="https://www.linkedin.com/in/khovakrishnapilato/"
				target="_blank"
				rel="author noopener noreferrer"
			>
				Khova Krishna Pilato
			</a>
			· v{version}
		</span>
		{#if LIBRARY.phone}
			<a class="phone" href="tel:{LIBRARY.phone.e164}">{LIBRARY.phone.label}</a>
		{/if}
	</span>
</footer>

<style>
	/* Discreto, al centro in fondo: lo scaffale resta protagonista. */
	footer {
		display: flex;
		justify-content: center;
		padding: 6px 16px clamp(8px, 1.5vh, 14px);
		font-size: calc(11.5px * var(--ui-scale));
		letter-spacing: 0.01em;
		color: var(--md-on-surface-variant);
	}

	.contacts {
		display: flex;
		flex-wrap: wrap;
		gap: 4px 24px;
		justify-content: center;
	}

	.contacts > * {
		flex: none;
		white-space: nowrap;
	}

	.phone {
		color: var(--md-on-surface);
		text-decoration: none;
	}

	/* La riga è sottile, il bersaglio no: l'area da toccare si allarga senza occupare spazio. */
	.contacts a {
		position: relative;
		color: var(--md-on-surface-variant);
	}

	.contacts a::after {
		position: absolute;
		inset: -14px -8px;
		content: '';
	}

	@media (height <= 500px) {
		footer {
			padding: 0 16px 2px;
			font-size: 11px;
			line-height: 16px;
		}
	}
</style>
