/** Picks which books fly between views and reads their starting poses from the DOM. */
import type { ShelfItem } from '#lib/catalog/shelf.ts';
import { NEARBY_PX } from '#lib/shelf3d/measures.ts';
import type { BookPose } from '#lib/shelf3d/engine.ts';
import type { Path } from './flight-path.ts';
import { reachFrom } from './reach.ts';
import { listOf, shelfEm, spineOf } from './shelf-dom.ts';

/** Minimum list row height. */
const ROW_PX = 60;

export interface Traveller {
	item: ShelfItem;
	pose: BookPose;
	home: BookPose;
	/** Visible in the starting view. */
	visible: boolean;
	/** Visible or just past the edge (shows in 3D): must leave with the rest. */
	near: boolean;
	flight: (Path & { start: number; landed: boolean }) | null;
}

export function poseOf(element: HTMLElement): BookPose {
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

function inside({ x, y, thickness, height }: BookPose, margin = 0): boolean {
	return (
		x + thickness / 2 > -margin &&
		x - thickness / 2 < window.innerWidth + margin &&
		y + height / 2 > 0 &&
		y - height / 2 < window.innerHeight
	);
}

/** Whether the spine's centre is inside its scroller's visible area. */
function seen(spine: HTMLElement, pose: BookPose): boolean {
	const scroller = spine.closest('.scroller')?.getBoundingClientRect();
	if (!inside(pose) || !scroller) return false;
	return listOf(spine)
		? pose.y > scroller.top && pose.y < scroller.bottom
		: pose.x > scroller.left && pose.x < scroller.right;
}

export function near(spine: HTMLElement, pose: BookPose): boolean {
	return listOf(spine) ? seen(spine, pose) : inside(pose, NEARBY_PX);
}

/** Off-screen list rows start/end just beyond the viewport so nothing pops in mid-air. */
export function offstage(spine: HTMLElement, pose: BookPose): BookPose {
	if (!listOf(spine)) return pose;
	const gap = pose.height * 1.2;
	return { ...pose, y: pose.y < window.innerHeight / 2 ? -gap : window.innerHeight + gap };
}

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
