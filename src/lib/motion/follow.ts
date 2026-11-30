/** Avvisa quando un elemento cambia posto o misura, o cambia la finestra. Restituisce come smettere. */
export function followPlace(element: HTMLElement, onmove: () => void): () => void {
	let frame = 0;
	let last = '';
	const update = () => {
		frame = 0;
		const { left, top, width, height } = element.getBoundingClientRect();
		const where = [left, top, width, height, window.innerWidth, window.innerHeight].join();
		if (where === last) return;
		last = where;
		onmove();
	};
	const schedule = () => {
		if (!frame) frame = requestAnimationFrame(update);
	};
	const resize = new ResizeObserver(schedule);
	resize.observe(element);
	const around = element.parentElement;
	if (around) {
		resize.observe(around);
		for (const child of around.children) resize.observe(child);
	}
	window.addEventListener('resize', schedule, { passive: true });
	window.addEventListener('scroll', schedule, { passive: true, capture: true });
	schedule();
	return () => {
		cancelAnimationFrame(frame);
		resize.disconnect();
		window.removeEventListener('resize', schedule);
		window.removeEventListener('scroll', schedule, true);
	};
}
