/** Opens and closes the book dialog. The book flies in 3D (shelf3d/flight.ts) when available, else as a flat spine. */

import type { Flight3D } from '#lib/shelf3d/held-book.ts';

interface SheetParts {
	backdrop: HTMLElement;
	shadow: HTMLElement;
}

interface FlightParts {
	/** Shelf spine: where the flight starts and ends. */
	source: HTMLElement;
	/** Landing slot in the dialog (rotated 90°). */
	slot: HTMLElement;
	flyer: HTMLElement;
	/** Dialog spine size relative to the shelf spine. */
	scale: number;
	tilted: boolean;
	flight: Flight3D | null;
}

const LANDED = 'translate(0px, 0px) scale(1) rotate(90deg)';
const LANDING_AT = 1000;

function onShelf({ source, slot, scale }: FlightParts, lift = 0): string {
	const from = source.getBoundingClientRect();
	const to = slot.getBoundingClientRect();
	const dx = from.left + from.width / 2 - (to.left + to.width / 2);
	const dy = from.top + from.height / 2 - (to.top + to.height / 2) - lift;
	return `translate(${dx}px, ${dy}px) scale(${(lift ? 1.05 : 1) / scale}) rotate(0deg)`;
}

function blur(on: boolean): Keyframe {
	// Animate opacity over a fixed CSS blur: animating the radius re-rasterizes every frame.
	return { opacity: on ? 1 : 0 };
}

/** Blurs the backdrop now; `reveal()` (called on take-off) schedules the shadow for the landing. */
export function openSheet({ backdrop, shadow }: SheetParts): { reveal: () => void } {
	backdrop.animate([blur(false), blur(true)], { duration: 900, easing: 'cubic-bezier(.25,.1,.25,1)' });
	const landing = [
		{ opacity: 0, transform: 'scale(.8, .4)' },
		{ opacity: 1, transform: 'none' }
	];
	const waiting = shadow.animate(landing, {
		duration: 620,
		easing: 'cubic-bezier(.2,.7,.2,1)',
		delay: LANDING_AT,
		fill: 'both'
	});
	waiting.pause();
	return {
		reveal() {
			waiting.play();
		}
	};
}

export async function flyIn(parts: FlightParts): Promise<void> {
	const { source, slot, flyer, tilted, flight } = parts;
	if (flight) {
		await flight.flyIn(source.getBoundingClientRect(), slot, tilted);
		return;
	}
	await flyer.animate(
		[
			{ transform: onShelf(parts), easing: 'cubic-bezier(.33,0,.15,1)' },
			{ offset: 0.24, transform: onShelf(parts, 28), easing: 'cubic-bezier(.5,0,.1,1)' },
			{ transform: LANDED }
		],
		{ duration: 1350 }
	).finished;
}

/** Returns this book while another one comes out; the dialog stays open. */
export async function giveWay(flight: Flight3D, source: HTMLElement, slot: HTMLElement): Promise<void> {
	source.dispatchEvent(new Event('shelf:make-room', { bubbles: true }));
	await flight.flyBack(source.getBoundingClientRect(), slot);
	flight.dispose();
}

export function passShadow(shadow: HTMLElement): void {
	shadow.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, easing: 'ease-in' });
	shadow.animate(
		[
			{ opacity: 0, transform: 'scale(.8, .4)' },
			{ opacity: 1, transform: 'none' }
		],
		{ duration: 620, delay: LANDING_AT, easing: 'cubic-bezier(.2,.7,.2,1)', fill: 'backwards' }
	);
}

export async function flyBack(parts: FlightParts & SheetParts): Promise<void> {
	const { source, slot, flyer, backdrop, shadow, flight } = parts;
	// Let leaning neighbours straighten now, so the slot is clear when the (fully shut) book returns.
	source.dispatchEvent(new Event('shelf:make-room', { bubbles: true }));
	if (flight) await flight.shutFully();
	shadow.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220, fill: 'forwards', easing: 'ease-in' });
	backdrop.animate([blur(true), blur(false)], {
		duration: 900,
		delay: 300,
		easing: 'cubic-bezier(.4,0,.2,1)',
		fill: 'forwards'
	});

	if (flight) {
		await flight.flyBack(source.getBoundingClientRect(), slot);
		return;
	}
	const back = flyer.animate(
		[
			{ transform: LANDED, easing: 'cubic-bezier(.55,0,.25,1)' },
			{ offset: 0.76, transform: onShelf(parts, 20), easing: 'cubic-bezier(.33,0,.2,1)' },
			{ transform: onShelf(parts) }
		],
		{ duration: 1100, delay: 140, fill: 'forwards' }
	);
	await back.finished;
}
