/** Quali libri volano da una vista all'altra, e da dove partono: ciò che si legge dalla pagina prima di muoverli. */
import type { ShelfItem } from '#lib/catalog/shelf.ts';
import { NEARBY_PX } from '#lib/shelf3d/measures.ts';
import type { MorphPose } from '#lib/shelf3d/morph.ts';
import type { Path } from './flight-path.ts';
import { reachFrom } from './reach.ts';
import { listOf, shelfEm, spineOf } from './shelf-dom.ts';

/** Una riga dell'elenco è alta almeno così: decide quante ce ne possono stare. */
const ROW_PX = 60;

export interface Traveller {
	item: ShelfItem;
	/** Dov'è adesso. */
	pose: MorphPose;
	home: MorphPose;
	/** Si vedeva nella vista di partenza. */
	visible: boolean;
	/** Si vedeva, o spunta appena i libri si sporgono: deve andarsene con gli altri. */
	near: boolean;
	flight: (Path & { start: number; landed: boolean }) | null;
}

export function poseOf(element: HTMLElement): MorphPose {
	const rect = element.getBoundingClientRect();
	return {
		x: rect.left + rect.width / 2,
		y: rect.top + rect.height / 2,
		z: 0,
		thickness: rect.width,
		height: rect.height,
		tilt: 0,
		roll: 0,
		yaw: 0
	};
}

function inside({ x, y, thickness, height }: MorphPose, margin = 0): boolean {
	return (
		x + thickness / 2 > -margin &&
		x - thickness / 2 < window.innerWidth + margin &&
		y + height / 2 > 0 &&
		y - height / 2 < window.innerHeight
	);
}

/** Il centro del dorso è nella parte che si vede: oltre il bordo di chi scorre non si vede più. */
function seen(spine: HTMLElement, pose: MorphPose): boolean {
	const scroller = spine.closest('.scroller')?.getBoundingClientRect();
	if (!inside(pose) || !scroller) return false;
	return listOf(spine)
		? pose.y > scroller.top && pose.y < scroller.bottom
		: pose.x > scroller.left && pose.x < scroller.right;
}

/** Sullo scaffale conta anche chi sta appena oltre i bordi: in 3D sporge, e la fila non deve finire a metà. */
export function near(spine: HTMLElement, pose: MorphPose): boolean {
	return listOf(spine) ? seen(spine, pose) : inside(pose, NEARBY_PX);
}

/** Nell'elenco chi non si vede aspetta appena oltre la finestra, intero: nessuno appare o svanisce a mezz'aria. */
export function offstage(spine: HTMLElement, pose: MorphPose): MorphPose {
	if (!listOf(spine)) return pose;
	const gap = pose.height * 1.2;
	return { ...pose, y: pose.y < window.innerHeight / 2 ? -gap : window.innerHeight + gap };
}

/** Quelli che si vedono in una delle due viste, o ne spuntano: tanti quanti ne entrano nella finestra. */
export function travellers(items: readonly ShelfItem[]): Traveller[] {
	const all = items.flatMap((item): Traveller[] => {
		const element = spineOf(item.book.id);
		if (!element) return [];
		const here = poseOf(element);
		const visible = seen(element, here);
		const home = visible ? here : offstage(element, here);
		return [{ item, home, visible, near: near(element, here), pose: home, flight: null }];
	});
	const lead = all.findIndex(({ visible }) => visible);
	if (lead < 0) return [];
	const em = shelfEm();
	const [from, to] = reachFrom(
		all.map(({ item }) => item.spine.width * em),
		lead,
		{ ahead: window.innerWidth + NEARBY_PX, behind: NEARBY_PX, rows: Math.ceil(window.innerHeight / ROW_PX) }
	);
	const first = Math.min(
		from,
		all.findIndex((book) => book.near)
	);
	return all.slice(first, Math.max(to, all.findLastIndex((book) => book.near) + 1));
}
