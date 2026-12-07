/** Interface of the held book (flight.ts). Free of Three.js so eagerly loaded components can import it. */
export interface Flight3D {
	/** `landing` is the dialog slot the book follows once landed. */
	flyIn: (shelf: DOMRect, landing: HTMLElement, tilted: boolean) => Promise<void>;
	flyBack: (shelf: DOMRect, landing: HTMLElement) => Promise<void>;
	drag: (dx: number, dy: number, ms: number) => void;
	hold: () => void;
	release: () => void;
	/** Multiplies the current zoom. */
	zoom: (by: number) => void;
	reset: () => void;
	/** Pages turned, or null when closed. */
	readonly page: number | null;
	open: () => void;
	shut: () => void;
	shutFully: () => Promise<void>;
	/** Going back past the first spread shuts the book. */
	turnPage: (by: 1 | -1) => void;
	grasp: (x: number, y: number) => Grip;
	/** Lifts the grabbable part under the mouse; true if there is one. */
	hover: (x: number, y: number) => boolean;
	hint: () => void;
	unhover: () => void;
	pull: (x: number) => void;
	letGo: () => void;
	/** Releases the surface; the shelf draws the book from here on. */
	dispose: () => void;
}

export type Grip = 'part' | 'book' | null;

export type BookEvent = 'lift' | 'land' | 'open' | 'shut' | 'page' | 'riffle' | 'slide' | 'home' | 'thud';

/** `x` −1..1 (left to right), `heavy` 0..1, `force` loudness multiplier. */
export interface Felt {
	x?: number;
	heavy?: number;
	force?: number;
}

/** Lightweight shelf model and detailed hand model URLs. */
export interface BookModels {
	shelf: string;
	hand: string;
}
