/**
 * Measurements shared with the Blender model and the Rust physics; each notes where its counterpart lives, and
 * measures.test.ts checks they match. Kept free of Three.js because eagerly loaded components import it.
 */

/** blender/book.py: SPINE_THICKNESS and BOOK_DEPTH, for a model of height 1. */
export const MODEL_THICKNESS = 0.14;
export const MODEL_DEPTH = 0.7;

/** physics/src/lib.rs: HEIGHT. Sets the pixel-to-metre scale. */
export const BOOK_HEIGHT_M = 0.21;
/** kg per metre of thickness (physics/src/lib.rs: HEIGHT × DEPTH × DENSITY). */
export const KG_PER_METRE = 20;

/** Shadow-receiving shelf depth and wall distance behind the spines, in scene pixels. */
export const SHELF_DEPTH = 220;
export const WALL_GAP = 140;
/** Kept faint on the shelf so no band shows under the edge. */
export const GROUND_SHADOW = 0.06;
export const WALL_SHADOW = 0.12;

/**
 * Where books stand, the plank is further away than its front edge and so looks narrower, by this much per side
 * (material.css: `--shelf-side`). Beyond it a book would float.
 */
const PLANK_SIDE = { share: 0.01724, px: 9 };

export const plankSide = (view: number): number => view * PLANK_SIDE.share + PLANK_SIDE.px;

/** Shelf.svelte: the negative margin of `.plank`. */
export const PLANK_OVERLAP = 8;

/** Books just beyond the shelf edge are still drawn: perspective shows their sides, and they must not pop in. */
export const NEARBY_PX = 300;
