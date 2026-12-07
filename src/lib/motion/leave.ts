/** Staggered exit whose total duration stays about the same however many elements there are. */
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
					easing: 'cubic-bezier(.4,0,.2,1)',
					fill: 'forwards'
				})
				// A cancelled animation counts as finished.
				.finished.catch(() => undefined)
		)
	);
}

/** Elements within the view, plus `beside` pixels on each side. */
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
