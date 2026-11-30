/** Le righe dell'elenco che si aprono e si chiudono dietro al loro dorso (WAAPI: si fermano da sole). */
const REVEAL_EASE = 'cubic-bezier(.2,.7,.1,1)';
/** La riga chiusa: resta scoperto solo il posto del dorso. */
const CLOSED = 'inset(8px calc(100% - 48px) 8px 8px round 16px)';
const OPEN = 'inset(0 0 0 0 round 16px)';
/** Ciò che entra in scena una cosa dopo l'altra. */
const TEXTS = '.title, .author, .year';

/** La riga nasce da dietro il dorso: prima la sua carta, poi titolo, autore e anno, uno dopo l'altro. */
export function openRow(row: HTMLElement): void {
	row.style.visibility = 'visible';
	row.animate(
		[
			{ clipPath: CLOSED, opacity: 0 },
			{ clipPath: OPEN, opacity: 1 }
		],
		{ duration: 820, easing: REVEAL_EASE }
	);
	for (const [index, text] of [...row.querySelectorAll(TEXTS)].entries()) {
		text.animate(
			[
				{ opacity: 0, transform: 'translateX(-14px)' },
				{ opacity: 1, transform: 'none' }
			],
			{ duration: 720, delay: 170 + index * 95, easing: REVEAL_EASE, fill: 'backwards' }
		);
	}
}

/** E si richiude dove era nata. */
export function closeRow(row: HTMLElement, delay: number): void {
	const timing = { delay, fill: 'both', easing: 'cubic-bezier(.4,0,.6,1)' } as const;
	for (const text of row.querySelectorAll(TEXTS)) {
		text.animate(
			[
				{ opacity: 1, transform: 'none' },
				{ opacity: 0, transform: 'translateX(-14px)' }
			],
			{ ...timing, duration: 240 }
		);
	}
	row.animate(
		[
			{ clipPath: OPEN, opacity: 1 },
			{ clipPath: CLOSED, opacity: 0 }
		],
		{ ...timing, duration: 360, delay: delay + 80 }
	);
}
