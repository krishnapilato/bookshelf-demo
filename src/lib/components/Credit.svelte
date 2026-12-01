<p>
	<a href="https://www.linkedin.com/in/khovakrishnapilato/" target="_blank" rel="author noopener noreferrer">
		Khova Krishna Pilato
	</a>
</p>

<style>
	/* Discreto, sotto la ricerca: lo scaffale resta protagonista. */
	p {
		margin: 2px 0 0;
		font-size: calc(12px * var(--ui-scale));
		letter-spacing: 0.01em;
		text-align: center;
		color: var(--md-on-surface-variant);
	}

	/* La riga è sottile, il bersaglio no: l'area da toccare si allarga senza occupare spazio. */
	a {
		position: relative;
		color: inherit;
	}

	a::after {
		position: absolute;
		inset: -12px -10px;
		content: '';
	}

	/* Telefono in orizzontale: accanto alla ricerca, in un angolo che non serve ad altro. */
	@media (height <= 500px) {
		p {
			margin-top: 0;
			font-size: 11px;
			line-height: 16px;
		}
	}
</style>
