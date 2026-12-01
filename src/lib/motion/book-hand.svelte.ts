/**
 * La mano sul libro: un dito lo gira, ne apre la copertina o volta le pagine; due lo avvicinano; un tocco lo apre. Un
 * colpo verso il basso lo rimette a posto, uno di lato, accanto al libro, passa al vicino sullo scaffale.
 */
import { SvelteMap } from 'svelte/reactivity';
import type { Flight3D } from '#lib/shelf3d/held-book.ts';

interface Point {
	x: number;
	y: number;
	at: number;
}

export interface HandParts {
	/** Il libro, quando è arrivato in mano. */
	flight: () => Flight3D | null;
	/** Dove sta il libro: la sua metà divide le due pagine. */
	middle: () => number;
	onclose: () => void;
	onneighbour: (by: 1 | -1) => void;
}

/** Meno di così è un tocco, non un trascinamento: un dito trema più di un mouse. */
const TAP_PX = 6;
const TAP_TOUCH_PX = 14;
/** Tenuto fermo un attimo prima di lasciarlo, il libro resta dov'è. */
const STILL_MS = 90;
/** Un lancio verso il basso: più veloce di così (px/ms), e molto più in giù che di lato. */
const THROW_SPEED = 1.15;
const THROW_PX = 60;
/** Un colpo di lato, o in giù, fuori dal libro. */
const SWIPE_PX = 64;
/** Quanto avvicina uno scatto della rotella. */
const WHEEL_ZOOM = 0.0011;

/** Cosa sta facendo la mano: gira il libro, muove una parte, scorre accanto, lo avvicina con due dita. */
type Doing = 'book' | 'part' | 'beside' | 'pinch' | null;

export class BookHand {
	/** La mano tiene qualcosa, o ha sotto qualcosa da prendere: lo dice il cursore. */
	gripped = $state(false);
	over = $state(false);
	/** Il gesto appena finito non era un clic: la scheda non si chiude. */
	swiped = false;

	private doing: Doing = null;
	private readonly fingers = new SvelteMap<number, Point>();
	private start: Point = { x: 0, y: 0, at: 0 };
	private last: Point = { x: 0, y: 0, at: 0 };
	private moved = false;
	private tapRoom = TAP_PX;
	/** Velocità verso il basso, px/ms, smorzata. */
	private falling = 0;
	private spread = 0;

	constructor(private readonly parts: HandParts) {}

	down(event: PointerEvent): void {
		const flight = this.parts.flight();
		if (!flight || event.button !== 0) return;
		const point = { x: event.clientX, y: event.clientY, at: event.timeStamp };
		this.fingers.set(event.pointerId, point);
		(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
		this.swiped = false;
		if (this.fingers.size === 2) {
			this.stop(flight);
			this.doing = 'pinch';
			this.spread = this.distance();
			return;
		}
		if (this.fingers.size > 2) return;
		const grip = flight.grasp(point.x, point.y);
		this.doing = grip ?? 'beside';
		this.gripped = grip !== null;
		this.moved = false;
		this.tapRoom = event.pointerType === 'touch' ? TAP_TOUCH_PX : TAP_PX;
		this.falling = 0;
		this.start = this.last = point;
		if (grip === 'book') flight.hold();
	}

	move(event: PointerEvent): void {
		const flight = this.parts.flight();
		if (!flight) return;
		const point = { x: event.clientX, y: event.clientY, at: event.timeStamp };
		if (!this.fingers.has(event.pointerId)) {
			if (event.pointerType === 'mouse') this.over = flight.hover(point.x, point.y);
			return;
		}
		this.fingers.set(event.pointerId, point);
		if (this.doing === 'pinch') this.pinch(flight);
		else this.drag(flight, point);
	}

	private pinch(flight: Flight3D): void {
		const spread = this.distance();
		if (this.spread > 0) flight.zoom(spread / this.spread);
		this.spread = spread;
		this.swiped = true;
	}

	private drag(flight: Flight3D, point: Point): void {
		this.moved ||= Math.hypot(point.x - this.start.x, point.y - this.start.y) > this.tapRoom;
		if (!this.moved) return;
		const ms = Math.max(1, point.at - this.last.at);
		this.falling = this.falling * 0.6 + ((point.y - this.last.y) / ms) * 0.4;
		if (this.doing === 'part') flight.pull(point.x);
		else if (this.doing === 'book' && flight.page === null) {
			flight.drag(point.x - this.last.x, point.y - this.last.y, ms);
		}
		this.last = point;
	}

	up(event: PointerEvent): void {
		const flight = this.parts.flight();
		const finger = this.fingers.get(event.pointerId);
		this.fingers.delete(event.pointerId);
		const { doing } = this;
		if (!flight || !finger || !doing || this.fingers.size > 0) return;
		this.doing = null;
		this.gripped = false;
		this.swiped ||= this.moved;
		const tapped = event.type === 'pointerup' && !this.moved;
		if (doing === 'part') flight.letGo();
		if (doing === 'beside') this.swipe();
		else if (doing !== 'pinch' && tapped) this.tap(flight, event.clientX);
		else if (doing === 'book') this.letGo(flight, event.timeStamp);
	}

	/** Un tocco apre il libro; da aperto volta la pagina toccata. */
	private tap(flight: Flight3D, x: number): void {
		this.swiped = true;
		if (flight.page === null) flight.open();
		else flight.turnPage(x > this.parts.middle() ? 1 : -1);
	}

	private letGo(flight: Flight3D, at: number): void {
		const still = at - this.last.at > STILL_MS;
		const down = this.last.y - this.start.y;
		const across = Math.abs(this.last.x - this.start.x);
		if (!still && this.falling > THROW_SPEED && down > THROW_PX && down > across * 1.4) {
			this.parts.onclose();
			return;
		}
		if (still) flight.hold();
		flight.release();
	}

	private swipe(): void {
		const across = this.last.x - this.start.x;
		const down = this.last.y - this.start.y;
		if (Math.abs(across) > SWIPE_PX && Math.abs(across) > Math.abs(down) * 1.6) {
			this.parts.onneighbour(across < 0 ? 1 : -1);
		} else if (down > SWIPE_PX && down > Math.abs(across) * 1.6) this.parts.onclose();
	}

	wheel(event: WheelEvent): void {
		const flight = this.parts.flight();
		if (!flight) return;
		event.preventDefault();
		flight.zoom(Math.exp(-event.deltaY * WHEEL_ZOOM));
	}

	leave(): void {
		this.over = false;
		this.parts.flight()?.unhover();
	}

	/** Arriva il secondo dito: ciò che faceva il primo si ferma dov'è. */
	private stop(flight: Flight3D): void {
		if (this.doing === 'part') flight.letGo();
		else flight.hold();
	}

	private distance(): number {
		const [a, b] = [...this.fingers.values()];
		return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
	}
}
