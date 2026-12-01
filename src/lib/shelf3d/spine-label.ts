import { AUTHOR_SPACE } from '#lib/catalog/spine-author.ts';
import type { Spine } from '#lib/catalog/spine.ts';
import type { Book } from '#lib/catalog/types.ts';
import { LIBRARY } from '#lib/text.ts';
import { age, seeded } from './wear.ts';

/** Risoluzione della texture: pixel per em del design (un dorso è alto 30em). Sullo scaffale ne bastano meno. */
const PX_PER_EM = 36;
export const SHELF_PX_PER_EM = 30;
const FONT = '"Roboto Flex Variable", system-ui, sans-serif';

type Measure = (text: string) => number;

/**
 * La stampa che si vede, o il suo rilievo: nel rosso quanto è alta la superficie, nel verde quanto è opaca, nel blu
 * quanto è metallo. Stessa impaginazione, quindi combaciano.
 */
export type Look = 'print' | 'relief';

interface Inks {
	ink: string;
	accent: string | CanvasGradient;
}

/** La carta plastificata è appena irregolare; l'inchiostro ci affonda di un soffio, la lamina di più, e brilla. */
const PRESSED = 'rgb(100 142 0)';
const PRESSED_FOIL = 'rgb(84 82 150)';
const isGold = (accent: string): boolean => accent === 'var(--spine-gold)';

/** Un riquadro di grana da ripetere, e qualche alone largo dove le mani hanno lucidato la carta. */
function drawRelief(ctx: CanvasRenderingContext2D, across: number, along: number, seed: string): void {
	const random = seeded(`${seed}-grana`);
	const tile = document.createElement('canvas');
	tile.width = tile.height = 96;
	const dots = tile.getContext('2d');
	if (!dots) return;
	dots.fillStyle = 'rgb(128 152 0)';
	dots.fillRect(0, 0, 96, 96);
	for (let i = 0; i < 2600; i++) {
		const height = Math.round(100 + random() * 56);
		dots.fillStyle = `rgb(${String(height)} ${String(Math.round(144 + random() * 18))} 0)`;
		const size = 1 + random() * 1.6;
		dots.fillRect(random() * 96, random() * 96, size, size);
	}
	ctx.fillStyle = ctx.createPattern(tile, 'repeat') ?? 'rgb(128 152 0)';
	ctx.fillRect(0, 0, across, along);
	for (let i = 0; i < 7; i++) {
		const [x, y, r] = [random() * across, random() * along, (0.12 + random() * 0.22) * along];
		const alone = ctx.createRadialGradient(x, y, 0, x, y, r);
		alone.addColorStop(0, 'rgb(128 112 0 / 32%)');
		alone.addColorStop(1, 'rgb(128 112 0 / 0%)');
		ctx.fillStyle = alone;
		ctx.fillRect(0, 0, across, along);
	}
}

/** Tronca con "…" finché il testo non sta in `maxWidth`. */
export function fitText(text: string, maxWidth: number, measure: Measure): string {
	if (measure(text) <= maxWidth) return text;
	let cut = text;
	while (cut && measure(`${cut}…`) > maxWidth) cut = cut.slice(0, -1).trimEnd();
	return `${cut}…`;
}

/** Va a capo tra le parole; ciò che non sta nelle righe disponibili finisce nei puntini dell'ultima. */
export function wrapText(text: string, maxWidth: number, maxLines: number, measure: Measure): string[] {
	const lines: string[] = [];
	for (const word of text.split(/\s+/).filter(Boolean)) {
		const last = lines.at(-1);
		if (last !== undefined && measure(`${last} ${word}`) <= maxWidth)
			lines[lines.length - 1] = `${last} ${word}`;
		else lines.push(word);
	}
	const visible = lines.slice(0, maxLines);
	const overflow = lines.slice(maxLines).join(' ');
	if (overflow) visible[maxLines - 1] = `${visible[maxLines - 1] ?? ''} ${overflow}`;
	return visible.map((line) => fitText(line, maxWidth, measure));
}

/** Risolve `var(--colore)` nel valore reale definito dal design system. */
export function cssColor(value: string): string {
	const name = /^var\((--[\w-]+)\)$/.exec(value)?.[1];
	return name ? getComputedStyle(document.documentElement).getPropertyValue(name).trim() : value;
}

/**
 * Disegna la faccia del dorso con la stessa impaginazione di Book.svelte:
 * fascia, titolo (1–2 righe), autore in maiuscolo e filetto, tutto ruotato lungo il dorso.
 */
export function drawSpineLabel(
	book: Book,
	spine: Spine,
	em = PX_PER_EM,
	look: Look = 'print'
): HTMLCanvasElement {
	const across = Math.round(spine.width * em);
	const along = Math.round(spine.height * em);
	const canvas = document.createElement('canvas');
	canvas.width = across;
	canvas.height = along;
	const ctx = canvas.getContext('2d');
	if (!ctx) return canvas;

	if (look === 'relief') drawRelief(ctx, across, along, book.id);
	else drawCloth(ctx, across, along, spine, book.id);

	// Da qui l'asse x corre lungo il dorso dal basso verso l'alto, l'asse y lo attraversa.
	ctx.translate(0, along);
	ctx.rotate(-Math.PI / 2);
	const middle = across / 2;
	const gap = 0.9 * em;
	const { ink, accent } = inksFor(spine, look, () => goldFoil(ctx, across));

	const ruleWidth = 0.18 * em;
	const ruleX = along - 1.2 * em - ruleWidth;
	if (spine.showRule) {
		ctx.fillStyle = accent;
		ctx.fillRect(ruleX, 0.8 * em, ruleWidth, across - 1.6 * em);
	}

	const bandWidth = spine.bandWidth * em;
	ctx.fillStyle = accent;
	ctx.fillRect(0, 0, bandWidth, across);

	ctx.fillStyle = ink;
	ctx.textBaseline = 'middle';
	const measure: Measure = (text) => ctx.measureText(text).width;
	const setFont = (weight: number, size: number, spacing: number) => {
		ctx.font = `${String(weight)} ${String(size)}px ${FONT}`;
		ctx.letterSpacing = `${String(spacing * size)}px`;
	};

	// L'autore sta sempre intero: se il carattere vero è più largo del previsto, si stringe ancora.
	const { lines: authorLines } = spine.author;
	let authorSize = spine.author.size * em;
	setFont(500, authorSize, 0.07);
	const widest = Math.max(1, ...authorLines.map(measure));
	authorSize *= Math.min(1, (AUTHOR_SPACE * em) / widest);
	setFont(500, authorSize, 0.07);
	const authorX = ruleX - gap - Math.max(0, ...authorLines.map(measure));
	drawLines(ctx, authorLines, authorX, middle, 1.12 * authorSize);

	const titleX = bandWidth + gap + spine.titleIndent * em;
	const title = fitTitle(book.title, spine, authorX - gap - titleX, across, em, (size) => {
		setFont(600, size, -0.01);
		return measure;
	});
	setFont(600, title.size, -0.01);
	drawLines(ctx, title.lines, titleX, middle, 1.04 * title.size);
	ctx.setTransform(1, 0, 0, 1, 0, 0);
	if (look === 'print') drawWear(ctx, across, along, book);
	return canvas;
}

function drawCloth(
	ctx: CanvasRenderingContext2D,
	across: number,
	along: number,
	spine: Spine,
	seed: string
): void {
	ctx.fillStyle = cssColor(spine.background);
	ctx.fillRect(0, 0, across, along);
	const cloth = ctx.createLinearGradient(0, 0, across, 0);
	cloth.addColorStop(0, 'rgb(0 0 0 / 12%)');
	cloth.addColorStop(0.12, 'rgb(255 255 255 / 9%)');
	cloth.addColorStop(0.38, 'rgb(255 255 255 / 0%)');
	cloth.addColorStop(1, 'rgb(0 0 0 / 12%)');
	ctx.fillStyle = cloth;
	ctx.fillRect(0, 0, across, along);
	drawFibres(ctx, across, along, seed);
}

function inksFor(spine: Spine, look: Look, foil: () => CanvasGradient): Inks {
	if (look === 'relief') return { ink: PRESSED, accent: isGold(spine.accent) ? PRESSED_FOIL : PRESSED };
	return {
		ink: cssColor(spine.foreground),
		accent: isGold(spine.accent) ? foil() : cssColor(spine.accent)
	};
}

/** Righe di testo centrate tra loro attraverso il dorso. */
function drawLines(
	ctx: CanvasRenderingContext2D,
	lines: string[],
	x: number,
	middle: number,
	lineHeight: number
): void {
	for (const [index, line] of lines.entries()) {
		ctx.fillText(line, x, middle + (index - (lines.length - 1) / 2) * lineHeight);
	}
}

/** Sotto questa grandezza (in em) un titolo non si legge più: solo allora si accettano i puntini. */
const MIN_TITLE = 0.6;

/** Il titolo intero, se c'è modo: più piccolo lascia posto a una riga in più, finché ci sta tutto. */
function fitTitle(
	text: string,
	spine: Spine,
	space: number,
	across: number,
	em: number,
	measureAt: (size: number) => Measure
): { lines: string[]; size: number } {
	let size = spine.titleSize * em;
	let lines = wrapText(text, space, spine.titleLines, measureAt(size));
	while (lines.some((line) => line.endsWith('…')) && size > MIN_TITLE * em) {
		size *= 0.95;
		const rows = Math.max(1, Math.floor((across - 0.5 * em) / (1.04 * size)));
		lines = wrapText(text, space, rows, measureAt(size));
	}
	return { lines, size };
}

/** Le fibre del cartoncino: macchie larghe e tenui, che si vedono solo da vicino. */
function drawFibres(ctx: CanvasRenderingContext2D, across: number, along: number, seed: string): void {
	const random = seeded(seed);
	for (let i = 0; i < 260; i++) {
		ctx.fillStyle = random() < 0.5 ? 'rgb(255 255 255 / 2.2%)' : 'rgb(0 0 0 / 2.2%)';
		const size = 2 + random() * 10;
		ctx.fillRect(random() * across, random() * along, size * 0.4, size * 2.4);
	}
}

/** L'uso: le cuffie e gli spigoli schiariti, qualche graffio lungo, di più sui libri vecchi. */
function drawWear(ctx: CanvasRenderingContext2D, across: number, along: number, { id, year }: Book): void {
	const random = seeded(`${id}-usura`);
	const amount = 0.15 + 0.85 * age(year);
	for (const [from, to] of [
		[0, 0.022 * along],
		[along, along - 0.022 * along]
	] as const) {
		const rub = ctx.createLinearGradient(0, from, 0, to);
		rub.addColorStop(0, `rgb(255 250 240 / ${String(26 * amount)}%)`);
		rub.addColorStop(1, 'rgb(255 250 240 / 0%)');
		ctx.fillStyle = rub;
		ctx.fillRect(0, Math.min(from, to), across, Math.abs(to - from));
	}
	const scratches = Math.round(14 * amount * random());
	ctx.lineCap = 'round';
	for (let i = 0; i < scratches; i++) {
		// Solo vicino agli spigoli: in mezzo disturberebbero il titolo.
		const edge = random() < 0.5 ? random() * 0.12 : 1 - random() * 0.12;
		const y = random() * along;
		ctx.strokeStyle = `rgb(255 250 240 / ${String(5 + 13 * random() * amount)}%)`;
		ctx.lineWidth = 0.6 + random();
		ctx.beginPath();
		ctx.moveTo(edge * across, y);
		ctx.lineTo(edge * across + (random() - 0.5) * 10, y + 14 + random() * 70);
		ctx.stroke();
	}
}

/** La lamina d'oro di fascia e filetto: un gradiente che la luce fa sembrare metallo. */
function goldFoil(ctx: CanvasRenderingContext2D, across: number): CanvasGradient {
	const foil = ctx.createLinearGradient(0, 0, 0, across);
	foil.addColorStop(0, '#a88443');
	foil.addColorStop(0.45, cssColor('var(--spine-gold)'));
	foil.addColorStop(0.55, '#e3c98d');
	foil.addColorStop(1, '#a88443');
	return foil;
}

/** Il taglio delle pagine: ogni foglio la sua riga, i fascicoli un'ombra appena più scura. */
export function drawPageEdges(): HTMLCanvasElement {
	const canvas = document.createElement('canvas');
	canvas.width = 1024;
	canvas.height = 64;
	const ctx = canvas.getContext('2d');
	if (!ctx) return canvas;
	const random = seeded('fogli');
	for (let x = 0; x < canvas.width; x++) {
		const signature = Math.abs(((x / canvas.width) * 12) % 1);
		const gap = x % 4 === 0 ? 9 : 0;
		const seam = Math.min(signature, 1 - signature) < 0.02 ? 7 : 0;
		const shade = 92 - gap - seam - random() * 5;
		ctx.fillStyle = `oklch(${String(shade)}% 0.013 88deg)`;
		ctx.fillRect(x, 0, 1, canvas.height);
		// Un foglio non è mai una riga perfetta: qualche tratto più chiaro o più scuro lungo il taglio.
		for (let i = 0; i < 2; i++) {
			ctx.fillStyle = random() < 0.5 ? 'rgb(255 255 255 / 10%)' : 'rgb(70 55 30 / 7%)';
			ctx.fillRect(x, random() * 64, 1, 4 + random() * 22);
		}
	}
	return canvas;
}

function drawBoard(
	ctx: CanvasRenderingContext2D,
	{ width, height }: HTMLCanvasElement,
	spine: Spine,
	look: Look,
	seed: string
): void {
	if (look === 'relief') {
		drawRelief(ctx, width, height, seed);
		return;
	}
	ctx.fillStyle = cssColor(spine.background);
	ctx.fillRect(0, 0, width, height);
	drawFibres(ctx, width, height, seed);
}

/** Angoli e spigoli schiariti dall'uso, come sul dorso. */
function drawWornCorners(ctx: CanvasRenderingContext2D, year: number | null): void {
	const worn = 0.1 + 0.6 * age(year);
	for (const [x, y] of [
		[256, 0],
		[512, 0],
		[256, 384],
		[512, 384],
		[0, 0],
		[0, 384]
	] as const) {
		const corner = ctx.createRadialGradient(x, y, 0, x, y, 26);
		corner.addColorStop(0, `rgb(255 250 240 / ${String(34 * worn)}%)`);
		corner.addColorStop(1, 'rgb(255 250 240 / 0%)');
		ctx.fillStyle = corner;
		ctx.fillRect(x - 26, y - 26, 52, 52);
	}
}

/** Due piatti in un atlas: il retro a sinistra, la copertina a destra (con il dorso alla sua sinistra, come si legge). */
export function drawCoverPrint(book: Book, spine: Spine, scale = 4, look: Look = 'print'): HTMLCanvasElement {
	const canvas = document.createElement('canvas');
	canvas.width = 512 * scale;
	canvas.height = 384 * scale;
	const ctx = canvas.getContext('2d');
	if (!ctx) return canvas;
	drawBoard(ctx, canvas, spine, look, book.id);
	// Si disegna a un quarto della misura e si ingrandisce: i caratteri restano nitidi anche da vicino.
	ctx.scale(scale, scale);
	const { ink, accent } = inksFor(spine, look, () => goldFoil(ctx, 256));
	for (const offset of [0, 256]) {
		ctx.strokeStyle = accent;
		ctx.globalAlpha = 1;
		ctx.lineWidth = 0.8;
		ctx.strokeRect(offset + 21, 24, 214, 336);
		ctx.strokeRect(offset + 25, 28, 206, 328);
	}
	ctx.globalAlpha = 1;
	ctx.textAlign = 'center';
	ctx.textBaseline = 'middle';
	ctx.fillStyle = ink;
	ctx.font = `500 12px ${FONT}`;
	const measure: Measure = (text) => ctx.measureText(text).width;
	const authorLines = wrapText(book.author.toUpperCase(), 188, 3, measure);
	for (const [index, line] of authorLines.entries()) ctx.fillText(line, 384, 70 + index * 15);
	ctx.font = `600 24px ${FONT}`;
	const lines = wrapText(book.title, 186, 5, measure);
	for (const [index, line] of lines.entries()) ctx.fillText(line, 384, 145 + index * 29);
	ctx.fillStyle = accent;
	ctx.fillRect(362, 306, 44, 1);
	ctx.font = `500 10px ${FONT}`;
	if (book.genres[0]) ctx.fillText(book.genres[0].toUpperCase(), 384, 329);
	// Il retro resta sobrio: nessuna sinossi o casa editrice inventata.
	ctx.font = `500 13px ${FONT}`;
	ctx.fillStyle = ink;
	const library = wrapText(LIBRARY.toUpperCase(), 150, 2, measure);
	for (const [index, line] of library.entries()) ctx.fillText(line, 128, 168 + index * 20);
	ctx.fillStyle = accent;
	ctx.fillRect(114, 213, 28, 1);
	if (book.year !== null) ctx.fillText(String(book.year), 128, 324);
	if (look === 'print') drawWornCorners(ctx, book.year);
	return canvas;
}

/** La grana del cartoncino rivestito, condivisa da tutte le copertine: fine e irregolare, senza trama. */
export function drawBoardGrain(): HTMLCanvasElement {
	const canvas = document.createElement('canvas');
	canvas.width = canvas.height = 256;
	const ctx = canvas.getContext('2d');
	if (!ctx) return canvas;
	const random = seeded('grana');
	ctx.fillStyle = 'rgb(128 128 128)';
	ctx.fillRect(0, 0, 256, 256);
	for (let i = 0; i < 9000; i++) {
		const shade = Math.round(108 + random() * 40);
		ctx.fillStyle = `rgb(${String(shade)} ${String(shade)} ${String(shade)} / 60%)`;
		const size = 1 + random() * 2.4;
		ctx.fillRect(random() * 256, random() * 256, size, size * (0.6 + random()));
	}
	return canvas;
}
