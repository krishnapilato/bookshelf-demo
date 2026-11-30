/** Cosa c'è stampato sulle prime pagine: solo quello che la biblioteca sa davvero del libro. */
import { LIBRARY } from '#lib/catalog/format.ts';
import { cardRows } from '#lib/catalog/pages.ts';
import type { Book } from '#lib/catalog/types.ts';
import type { Spine } from '#lib/catalog/spine.ts';
import { cssColor, wrapText } from './spine-label.ts';

const FONT = '"Roboto Flex Variable", system-ui, sans-serif';
const WIDTH = 800;
const HEIGHT = 1200;
const INK = '#2b2723';
const FAINT = '#6f675d';

/** I bordi di un foglio sono appena più scuri: è da lì che la carta invecchia. */
function edges(ctx: CanvasRenderingContext2D): void {
	const depth = 46;
	for (const [x0, y0, x1, y1] of [
		[0, 0, depth, 0],
		[WIDTH, 0, WIDTH - depth, 0],
		[0, 0, 0, depth],
		[0, HEIGHT, 0, HEIGHT - depth]
	] as const) {
		const shade = ctx.createLinearGradient(x0, y0, x1, y1);
		shade.addColorStop(0, 'rgb(150 120 70 / 20%)');
		shade.addColorStop(0.25, 'rgb(150 120 70 / 7%)');
		shade.addColorStop(1, 'rgb(150 120 70 / 0%)');
		ctx.fillStyle = shade;
		ctx.fillRect(0, 0, WIDTH, HEIGHT);
	}
}

function sheet(): [HTMLCanvasElement, CanvasRenderingContext2D | null] {
	const canvas = document.createElement('canvas');
	canvas.width = WIDTH;
	canvas.height = HEIGHT;
	const ctx = canvas.getContext('2d');
	if (ctx) {
		ctx.fillStyle = '#fff';
		ctx.fillRect(0, 0, WIDTH, HEIGHT);
		edges(ctx);
		ctx.textAlign = 'center';
		ctx.textBaseline = 'middle';
	}
	return [canvas, ctx];
}

function lines(
	ctx: CanvasRenderingContext2D,
	text: string,
	size: number,
	weight: number,
	top: number,
	most: number
): number {
	ctx.font = `${String(weight)} ${String(size)}px ${FONT}`;
	const rows = wrapText(text, WIDTH * 0.74, most, (part) => ctx.measureText(part).width);
	for (const [index, row] of rows.entries()) ctx.fillText(row, WIDTH / 2, top + index * size * 1.2);
	return top + rows.length * size * 1.2;
}

/**
 * La carta da guardia: un motivo minuto da legatoria, rombi e punti, nella tinta della tela. Copre l'interno della
 * copertina e il primo foglio.
 */
export function drawEndpaper(spine: Spine): HTMLCanvasElement {
	const [canvas, ctx] = sheet();
	if (!ctx) return canvas;
	const cloth = cssColor(spine.background);
	ctx.fillStyle = `color-mix(in oklab, ${cloth} 9%, #f1e5cc)`;
	ctx.fillRect(0, 0, WIDTH, HEIGHT);
	const step = 40;
	ctx.strokeStyle = ctx.fillStyle = `color-mix(in oklab, ${cloth} 88%, #f1e5cc)`;
	ctx.lineWidth = 1.5;
	for (let y = 0; y <= HEIGHT / step; y++) {
		for (let x = 0; x <= WIDTH / step; x++) {
			const [cx, cy] = [(x + (y % 2) / 2) * step, y * step];
			ctx.beginPath();
			ctx.moveTo(cx, cy - 9);
			ctx.lineTo(cx + 9, cy);
			ctx.lineTo(cx, cy + 9);
			ctx.lineTo(cx - 9, cy);
			ctx.closePath();
			ctx.stroke();
			ctx.beginPath();
			ctx.arc(cx, cy, 2.2, 0, Math.PI * 2);
			ctx.fill();
		}
	}
	edges(ctx);
	return canvas;
}

export function drawBlank(): HTMLCanvasElement {
	return sheet()[0];
}

/** L'occhietto: soltanto il titolo, piccolo, in alto. */
export function drawHalfTitle({ title }: Book): HTMLCanvasElement {
	const [canvas, ctx] = sheet();
	if (!ctx) return canvas;
	ctx.fillStyle = INK;
	lines(ctx, title, 34, 500, 360, 4);
	return canvas;
}

export function drawTitlePage({ title, author, genres, year }: Book): HTMLCanvasElement {
	const [canvas, ctx] = sheet();
	if (!ctx) return canvas;
	ctx.fillStyle = FAINT;
	ctx.letterSpacing = '4px';
	lines(ctx, author.toUpperCase(), 28, 500, 190, 3);
	ctx.letterSpacing = '0px';
	ctx.fillStyle = INK;
	const below = lines(ctx, title, 68, 600, 400, 6);
	ctx.fillStyle = FAINT;
	ctx.fillRect(WIDTH / 2 - 40, below + 24, 80, 2);
	if (genres[0]) lines(ctx, genres[0], 28, 400, below + 84, 1);
	lines(
		ctx,
		[LIBRARY.name, year === null ? '' : String(year)].filter(Boolean).join(' · '),
		24,
		400,
		HEIGHT - 120,
		1
	);
	return canvas;
}

/** La scheda della biblioteca, come il cartoncino incollato nei libri in prestito. */
export function drawCard(book: Book): HTMLCanvasElement {
	const [canvas, ctx] = sheet();
	if (!ctx) return canvas;
	const left = WIDTH * 0.16;
	const across = WIDTH * 0.68;
	const rows = cardRows(book);
	const top = 300;
	ctx.strokeStyle = '#b9ae9c';
	ctx.lineWidth = 2;
	ctx.strokeRect(left, top, across, 120 + rows.length * 106);
	ctx.fillStyle = FAINT;
	ctx.letterSpacing = '3px';
	lines(ctx, LIBRARY.name.toUpperCase(), 20, 500, top + 52, 1);
	ctx.letterSpacing = '0px';
	ctx.textAlign = 'left';
	for (const [index, [name, value]] of rows.entries()) {
		const y = top + 128 + index * 106;
		ctx.fillStyle = FAINT;
		ctx.font = `400 19px ${FONT}`;
		ctx.fillText(name, left + 36, y);
		ctx.fillStyle = INK;
		ctx.font = `500 27px ${FONT}`;
		const [first = ''] = wrapText(value, across - 72, 1, (part) => ctx.measureText(part).width);
		ctx.fillText(first, left + 36, y + 34);
		ctx.fillStyle = '#ddd3c2';
		ctx.fillRect(left + 36, y + 64, across - 72, 1);
	}
	return canvas;
}

export function drawExLibris(): HTMLCanvasElement {
	const [canvas, ctx] = sheet();
	if (!ctx) return canvas;
	ctx.fillStyle = FAINT;
	lines(ctx, 'Ex libris', 26, 400, 520, 1);
	ctx.fillStyle = INK;
	lines(ctx, LIBRARY.name, 34, 500, 580, 2);
	return canvas;
}
