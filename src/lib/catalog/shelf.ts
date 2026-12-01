import type { Spine } from './spine.ts';
import type { Book } from './types.ts';

export interface ShelfItem {
	book: Book;
	spine: Spine;
}

/** L'etichetta sopra il libro indicato. */
export interface CaptionOf {
	x: number;
	book: Book;
	visible: boolean;
}

/** Il libro scelto sullo scaffale, con quello che serve alla modale per farlo volare. */
export interface OpenedBook {
	book: Book;
	spine: Spine;
	source: HTMLElement;
	shelfFontSize: number;
	/** Lo scaffale è in 3D: il volo parte e rientra con il libro piegato verso chi guarda. */
	shelf3d: boolean;
	/** Al clic il libro era già piegato (hover o focus). */
	tilted: boolean;
}
