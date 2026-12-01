/** Come si muovono i dorsi quando lo scaffale cambia: la prima volta cadono sul ripiano, una ricerca li sposta. */
import { NEARBY_PX } from '#lib/shelf3d/measures.ts';

/** Tra un libro che cade e il successivo; tutti insieme durano circa lo stesso, pochi o tanti che siano. */
const DROP_STEP_MS = 46;
const MAX_DROP_MS = 1100;
const FALL_MS = 620;
/** Quanto rimbalza un libro sottile, in pixel: uno spesso quasi niente. */
const BOUNCE_PX = 9;

const SHIFT_MS = 900;
const ENTER_STEP_MS = 22;

/** Un'animazione annullata (un'altra ricerca) conta come finita. */
const ended = (animation: Animation): Promise<unknown> => animation.finished.catch(() => undefined);

/** Dove sta un dorso senza le sue animazioni. */
function near(button: HTMLElement, view: DOMRect): DOMRect | null {
	const rect = button.getBoundingClientRect();
	return rect.left < view.right + NEARBY_PX && rect.right > view.left - NEARBY_PX ? rect : null;
}

/**
 * I libri cadono sul ripiano, uno dopo l'altro, e ognuno si assesta secondo il suo peso. Partono da sopra il bordo dello
 * scaffale, che li taglia: nessuna dissolvenza.
 */
export async function dropIn(buttons: readonly HTMLElement[], view: DOMRect): Promise<void> {
	const falling = buttons.flatMap((button) => {
		const rect = near(button, view);
		return rect ? [{ button, rect }] : [];
	});
	const step = Math.min(DROP_STEP_MS, MAX_DROP_MS / Math.max(1, falling.length));
	await Promise.all(
		falling.map(({ button, rect }, index) => {
			// Dall'altezza dello scaffale, non dal dorso: in questo momento aspetta ancora sopra il bordo.
			const above = -(view.height + 40);
			const heavy = Math.min(1, rect.width / 62);
			const bounce = -BOUNCE_PX * (1.25 - heavy);
			return ended(
				button.animate(
					[
						{ transform: `translateY(${String(above)}px)`, easing: 'cubic-bezier(.5,0,.85,.5)' },
						{ transform: 'translateY(0)', offset: 0.6, easing: 'cubic-bezier(.15,.6,.4,1)' },
						{
							transform: `translateY(${String(bounce)}px)`,
							offset: 0.76,
							easing: 'cubic-bezier(.6,0,.85,.4)'
						},
						{ transform: 'none' }
					],
					{ duration: FALL_MS * 1.5, delay: index * step, fill: 'backwards' }
				)
			);
		})
	);
}

/** Dove sono i dorsi adesso, per sapere da dove partono quando l'ordine cambia. */
export function places(entries: Iterable<[string, HTMLElement | undefined]>): Map<string, number> {
	const found = new Map<string, number>();
	for (const [id, button] of entries) {
		if (button?.isConnected) found.set(id, button.getBoundingClientRect().left);
	}
	return found;
}

/** Dove fermare lo scaffale perché il primo libro si veda intero; in fondo, dov'è. */
export function nearestBook(scroller: HTMLElement, entries: [string, HTMLElement | undefined][]): number {
	const { scrollLeft, scrollWidth, clientWidth } = scroller;
	const lefts = entries.map(([, button]) => button?.offsetLeft ?? 0);
	const first = lefts[0] ?? 0;
	if (scrollLeft >= scrollWidth - clientWidth - 1) return scrollLeft;
	return lefts
		.map((left) => left - first)
		.reduce((best, at) => (Math.abs(at - scrollLeft) < Math.abs(best - scrollLeft) ? at : best), 0);
}

/** Una ricerca sposta i libri: chi resta scorre al suo posto nuovo, chi arriva entra dal bordo, in fila. */
export async function rearrange(
	entries: Iterable<[string, HTMLElement | undefined]>,
	before: ReadonlyMap<string, number>,
	view: DOMRect
): Promise<void> {
	// Prima si leggono tutti i posti, poi si muove: alternarli costerebbe un'impaginazione a libro.
	const moves = [...entries].flatMap(([id, button]) => {
		const rect = button && near(button, view);
		if (!button || !rect) return [];
		const was = before.get(id);
		return [{ button, to: rect.left, was }];
	});
	let entering = 0;
	const moving: Promise<unknown>[] = [];
	for (const { button, to, was } of moves) {
		const from = was ?? Math.max(view.right, to) + 60;
		const delay = was === undefined ? 120 + entering++ * ENTER_STEP_MS : 0;
		if (Math.abs(from - to) < 1) continue;
		const animation = button.animate(
			[{ transform: `translateX(${String(from - to)}px)` }, { transform: 'none' }],
			{ duration: SHIFT_MS, delay, easing: 'cubic-bezier(.3,.05,.15,1)', fill: 'backwards' }
		);
		moving.push(ended(animation));
	}
	await Promise.all(moving);
}
