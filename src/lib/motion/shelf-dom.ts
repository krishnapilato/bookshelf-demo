/**
 * Dove sono, nella pagina, le parti che il volo tra scaffale ed elenco deve trovare. I nomi stanno in attributi
 * `data-part` nei componenti (Shelf, Shelf3D, BookList) e non nelle classi: cambiare uno stile non rompe il volo.
 */
type Part = 'shelf' | 'layer' | 'books' | 'plank' | 'list' | 'row';

const parts = (name: Part): HTMLElement[] => [
	...document.querySelectorAll<HTMLElement>(`[data-part="${name}"]`)
];
const part = (name: Part): HTMLElement | null => parts(name)[0] ?? null;

/** Il dorso di un libro: il bottone sullo scaffale, o la miniatura nell'elenco. */
export const spineOf = (id: string): HTMLElement | null =>
	document.querySelector<HTMLElement>(`[data-spine="${CSS.escape(id)}"]`);

export const rowOf = (id: string): HTMLElement | null =>
	spineOf(id)?.closest<HTMLElement>('[data-part="row"]') ?? null;
export const allRows = (): HTMLElement[] => parts('row');
export const listOf = (spine: HTMLElement): HTMLElement | null =>
	spine.closest<HTMLElement>('[data-part="list"]');
/** Ciò che scorre attorno a un dorso, nell'una o nell'altra vista. */
export const scrollerOf = (spine: HTMLElement): HTMLElement | null => spine.closest<HTMLElement>('.scroller');

export const shelf = (): HTMLElement | null => part('shelf');
export const plank = (): HTMLElement | null => part('plank');
/** Ciò che disegna i libri sullo scaffale: lo strato 3D e la fila dei bottoni. */
export const shelfDrawing = (): HTMLElement[] => [...parts('layer'), ...parts('books')];
/** Quanti pixel vale un'unità dei dorsi sullo scaffale (`--shelf-em`), anche quando lo scaffale non c'è. */
export function shelfEm(): number {
	const probe = document.createElement('div');
	probe.style.cssText = 'position:fixed;visibility:hidden;width:var(--shelf-em)';
	document.body.append(probe);
	const { width } = probe.getBoundingClientRect();
	probe.remove();
	return width;
}

/** Un dorso qualsiasi dello scaffale: hanno tutti la stessa altezza e la stessa base. */
export const anySpine = (): HTMLElement | null =>
	part('books')?.querySelector<HTMLElement>('[data-spine]') ?? null;
