/** CSS-shelf animations: books dropping onto the plank and FLIP rearranging after a search. */
import { NEARBY_PX } from '#lib/shelf3d/measures.ts';

const DROP_STEP_MS = 46;
const MAX_DROP_MS = 1100;
const FALL_MS = 620;
/** Bounce of the thinnest book; thicker books bounce less. */
const BOUNCE_PX = 9;

const SHIFT_MS = 900;
const ENTER_STEP_MS = 22;

/** A cancelled animation (e.g. by another search) counts as finished. */
const ended = (animation: Animation): Promise<unknown> => animation.finished.catch(() => undefined);

/** The spine's rect if it is within the view (plus margin), else null. */
function near(button: HTMLElement, view: DOMRect): DOMRect | null {
	const rect = button.getBoundingClientRect();
	return rect.left < view.right + NEARBY_PX && rect.right > view.left - NEARBY_PX ? rect : null;
}

export async function dropIn(buttons: readonly HTMLElement[], view: DOMRect): Promise<void> {
	const falling = buttons.flatMap((button) => {
		const rect = near(button, view);
		return rect ? [{ button, rect }] : [];
	});
	const step = Math.min(DROP_STEP_MS, MAX_DROP_MS / Math.max(1, falling.length));
	await Promise.all(
		falling.map(({ button, rect }, index) => {
			// Start above the shelf's clipped top edge.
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

export function places(entries: Iterable<[string, HTMLElement | undefined]>): Map<string, number> {
	const found = new Map<string, number>();
	for (const [id, button] of entries) {
		if (button?.isConnected) found.set(id, button.getBoundingClientRect().left);
	}
	return found;
}

/** Scroll offset that shows the nearest book in full; unchanged at the very end. */
export function nearestBook(scroller: HTMLElement, entries: [string, HTMLElement | undefined][]): number {
	const { scrollLeft, scrollWidth, clientWidth } = scroller;
	const lefts = entries.map(([, button]) => button?.offsetLeft ?? 0);
	const first = lefts[0] ?? 0;
	if (scrollLeft >= scrollWidth - clientWidth - 1) return scrollLeft;
	return lefts
		.map((left) => left - first)
		.reduce((best, at) => (Math.abs(at - scrollLeft) < Math.abs(best - scrollLeft) ? at : best), 0);
}

/** Books that stay slide to their new place; new ones enter from the right edge. */
export async function rearrange(
	entries: Iterable<[string, HTMLElement | undefined]>,
	before: ReadonlyMap<string, number>,
	view: DOMRect
): Promise<void> {
	// Read every rect before animating to avoid layout thrashing.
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
