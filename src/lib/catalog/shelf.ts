import type { Spine } from './spine.ts';
import type { Book } from './types.ts';

export interface ShelfItem {
	book: Book;
	spine: Spine;
}

export interface CaptionOf {
	x: number;
	book: Book;
	visible: boolean;
}

/** A book picked from the shelf, with what the modal needs to fly it out. */
export interface OpenedBook {
	book: Book;
	spine: Spine;
	source: HTMLElement;
	shelfFontSize: number;
	shelf3d: boolean;
	/** Already tilted towards the viewer (hover or focus) when clicked. */
	tilted: boolean;
}
