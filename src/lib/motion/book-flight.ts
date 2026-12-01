/**
 * Apertura e chiusura della scheda. La scheda si apre subito; il libro vola in 3D
 * (src/lib/shelf3d/flight.ts) quando WebGL c'è, altrimenti vola il dorso HTML, piatto.
 */

import type { Flight3D } from '#lib/shelf3d/held-book.ts';

interface SheetParts {
	backdrop: HTMLElement;
	shadow: HTMLElement;
}

interface FlightParts {
	/** Il dorso sullo scaffale: punto di partenza e di ritorno. */
	source: HTMLElement;
	/** Lo spazio nella scheda dove il libro atterra, girato di 90°. */
	slot: HTMLElement;
	flyer: HTMLElement;
	/** Quanto il dorso nella scheda è più grande di quello sullo scaffale. */
	scale: number;
	/** Il libro era già piegato verso chi guarda (hover o focus). */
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
	// Il blur resta costante nel CSS: animarne il raggio ricomputa lo sfondo a ogni frame.
	return { opacity: on ? 1 : 0 };
}

/** Lo sfondo si sfoca subito. L'ombra resta nascosta: `reveal()`, al decollo, la fa nascere all'atterraggio. */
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

/** Il libro torna al suo posto mentre un altro esce: la scheda resta. */
export async function giveWay(flight: Flight3D, source: HTMLElement, slot: HTMLElement): Promise<void> {
	source.dispatchEvent(new Event('dorso:make-room', { bubbles: true }));
	await flight.flyBack(source.getBoundingClientRect(), slot);
	flight.dispose();
}

/** L'ombra se ne va con il libro di prima e torna con quello nuovo. */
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
	// Prima si chiude del tutto, poi torna: un libro non si rimette a posto aperto, e fino ad allora la scheda resta.
	// I vicini che si erano appoggiati si raddrizzano già adesso: quando lui torna, il suo posto è lì, vuoto.
	source.dispatchEvent(new Event('dorso:make-room', { bubbles: true }));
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
