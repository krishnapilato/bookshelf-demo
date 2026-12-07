/** List rows that unfold from behind their mini spine. */
const REVEAL_EASE = 'cubic-bezier(.2,.7,.1,1)';
/** Closed: only the spine slot shows. */
const CLOSED = 'inset(8px calc(100% - 48px) 8px 8px round 16px)';
const OPEN = 'inset(0 0 0 0 round 16px)';
const TEXTS = '.title, .author, .year';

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
