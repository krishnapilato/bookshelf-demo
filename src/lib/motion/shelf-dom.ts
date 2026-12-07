/** DOM lookups for the shelf/list flight. Uses `data-part` attributes rather than classes so styling can change freely. */
type Part = 'shelf' | 'layer' | 'books' | 'plank' | 'list' | 'row';

const parts = (name: Part): HTMLElement[] => [
	...document.querySelectorAll<HTMLElement>(`[data-part="${name}"]`)
];
const part = (name: Part): HTMLElement | null => parts(name)[0] ?? null;

/** The shelf button or the list thumbnail. */
export const spineOf = (id: string): HTMLElement | null =>
	document.querySelector<HTMLElement>(`[data-spine="${CSS.escape(id)}"]`);

export const rowOf = (id: string): HTMLElement | null =>
	spineOf(id)?.closest<HTMLElement>('[data-part="row"]') ?? null;
export const allRows = (): HTMLElement[] => parts('row');
export const listOf = (spine: HTMLElement): HTMLElement | null =>
	spine.closest<HTMLElement>('[data-part="list"]');
export const scrollerOf = (spine: HTMLElement): HTMLElement | null => spine.closest<HTMLElement>('.scroller');

export const shelf = (): HTMLElement | null => part('shelf');
export const plank = (): HTMLElement | null => part('plank');
export const shelfDrawing = (): HTMLElement[] => [...parts('layer'), ...parts('books')];
/** Pixel value of `--shelf-em`, even when the shelf is not mounted. */
export function shelfEm(): number {
	const probe = document.createElement('div');
	probe.style.cssText = 'position:fixed;visibility:hidden;width:var(--shelf-em)';
	document.body.append(probe);
	const { width } = probe.getBoundingClientRect();
	probe.remove();
	return width;
}

/** Any spine works: they share height and baseline. */
export const anySpine = (): HTMLElement | null =>
	part('books')?.querySelector<HTMLElement>('[data-spine]') ?? null;
