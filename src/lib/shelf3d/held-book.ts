/** Cosa sa fare il libro in mano (flight.ts). Niente Three.js qui: lo leggono anche i componenti che si caricano subito. */
export interface Flight3D {
	/** `landing` è il posto del libro nella scheda: una volta atterrato, il libro lo segue. */
	flyIn: (shelf: DOMRect, landing: HTMLElement, tilted: boolean) => Promise<void>;
	flyBack: (shelf: DOMRect, landing: HTMLElement) => Promise<void>;
	/** Con il libro in mano: trascinarlo, tenerlo fermo, lasciarlo andare, rimetterlo di tre quarti. */
	drag: (dx: number, dy: number, ms: number) => void;
	hold: () => void;
	release: () => void;
	/** Lo avvicina o lo allontana di tanto, rispetto a ora. */
	zoom: (by: number) => void;
	reset: () => void;
	/** Aperto a questo numero di pagine girate; null se è chiuso. */
	readonly page: number | null;
	open: () => void;
	shut: () => void;
	/** Si chiude, e avvisa quando è chiuso del tutto. */
	shutFully: () => Promise<void>;
	/** Avanti (1) o indietro (-1); tornando indietro dalla prima, si chiude. */
	turnPage: (by: 1 | -1) => void;
	/** Cosa c'è sotto il dito: se è la copertina o una pagina, la si tiene. */
	grasp: (x: number, y: number) => Grip;
	/** Sotto il mouse: la parte che si può prendere si solleva un poco. Vero se c'è qualcosa da prendere. */
	hover: (x: number, y: number) => boolean;
	/** La copertina si solleva e ricade: si può aprire. */
	hint: () => void;
	unhover: () => void;
	/** Porta ciò che si tiene sotto il dito. */
	pull: (x: number) => void;
	letGo: () => void;
	/** Lascia la superficie: da qui in poi lo disegna lo scaffale. */
	dispose: () => void;
}

/** Cosa si è afferrato: una parte che si apre, il libro intero, o niente. */
export type Grip = 'part' | 'book' | null;

/** Cosa è successo al libro, per chi lo fa sentire. */
export type BookEvent = 'lift' | 'land' | 'open' | 'shut' | 'page' | 'riffle' | 'slide' | 'home' | 'thud';

/** Dove e come si sente: `x` da -1 (sinistra) a 1, `heavy` da 0 (sottile) a 1, `force` quanto forte. */
export interface Felt {
	x?: number;
	heavy?: number;
	force?: number;
}

/** I modelli: quello leggero dello scaffale, che accende il motore, e quello dettagliato da tenere in mano. */
export interface BookModels {
	shelf: string;
	hand: string;
}
