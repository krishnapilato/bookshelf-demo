/** Un elemento dopo l'altro esce di scena; tutti insieme durano circa lo stesso, pochi o tanti che siano. */
export async function leaveInTurn(
	elements: readonly HTMLElement[],
	keyframes: Keyframe[],
	duration: number,
	spread: number
): Promise<void> {
	const step = elements.length > 1 ? Math.min(40, spread / (elements.length - 1)) : 0;
	await Promise.all(
		elements.map((element, index) =>
			element
				.animate(keyframes, {
					duration,
					delay: index * step,
					// Parte e si ferma piano: niente scatti, la dissolvenza si vede tutta.
					easing: 'cubic-bezier(.4,0,.2,1)',
					fill: 'forwards'
				})
				// Un'animazione annullata conta come finita.
				.finished.catch(() => undefined)
		)
	);
}

/** Solo quelli che si vedono, più una fascia ai lati: gli altri non vale la pena aspettarli. */
export function visibleIn(
	view: HTMLElement,
	elements: Iterable<HTMLElement | undefined>,
	beside = 0
): HTMLElement[] {
	const bounds = view.getBoundingClientRect();
	return [...elements].filter((element): element is HTMLElement => {
		if (!element) return false;
		const rect = element.getBoundingClientRect();
		return (
			rect.right > bounds.left - beside &&
			rect.left < bounds.right + beside &&
			rect.bottom > bounds.top &&
			rect.top < bounds.bottom
		);
	});
}
