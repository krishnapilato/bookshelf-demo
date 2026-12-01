/**
 * Le misure che il codice, il modello di Blender e la fisica in Rust devono avere uguali. Cambiarne una qui non basta:
 * accanto a ognuna c'è dove si trova l'altra metà, e measures.test.ts si accorge se non combaciano.
 * Niente Three.js in questo file: lo importano anche i componenti che si caricano subito.
 */

/** Modello (blender/book.py: SPINE_THICKNESS e BOOK_DEPTH), con altezza 1. */
export const MODEL_THICKNESS = 0.14;
export const MODEL_DEPTH = 0.7;

/** Un libro è alto 21 cm (physics/src/lib.rs: HEIGHT): da qui la scala tra pixel e metri. */
export const BOOK_HEIGHT_M = 0.21;
/** kg per metro di spessore (physics/src/lib.rs: HEIGHT × DEPTH × DENSITY). */
export const KG_PER_METRE = 20;

/** Profondità della mensola che riceve le ombre, e distanza della parete dietro i dorsi (pixel della scena). */
export const SHELF_DEPTH = 220;
export const WALL_GAP = 140;
/** Quanto si scuriscono. Sulla mensola è solo un accenno: sotto il bordo non deve vedersi una fascia. */
export const GROUND_SHADOW = 0.06;
export const WALL_SHADOW = 0.12;

/**
 * Dove poggiano i libri la tavola è più lontana del suo bordo, quindi in vista più stretta: di tanto per lato, in parti
 * della vista e in pixel (material.css: `--shelf-side`). Oltre, un libro starebbe nel vuoto.
 */
const PLANK_SIDE = { share: 0.01724, px: 9 };

export const plankSide = (view: number): number => view * PLANK_SIDE.share + PLANK_SIDE.px;

/** Quanto la tavola della pagina sale sotto i libri (Shelf.svelte: il margine di `.plank`). */
export const PLANK_OVERLAP = 8;

/**
 * Oltre il bordo dello scaffale i libri in 3D ci sono già: la prospettiva ne fa sporgere il fianco, e mentre si
 * scorre non compaiono di colpo.
 */
export const NEARBY_PX = 300;
