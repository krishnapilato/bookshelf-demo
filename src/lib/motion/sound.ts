/**
 * I suoni di un libro, campione per campione: carta che striscia e scricchiola, tela contro tela, cartone sul legno.
 * Nessuna nota: un libro non suona, fa rumore, e il legno lo smorza in pochi centesimi. Solo conti, senza browser.
 */
import type { BookEvent } from '#lib/shelf3d/held-book.ts';

/** Un filtro a stato variabile: lascia passare la banda attorno a `hertz`, stretta quanto vuole `q`. */
class Filter {
	private low = 0;
	private band = 0;

	constructor(private readonly rate: number) {}

	step(input: number, hertz: number, q: number): { low: number; band: number; high: number } {
		const f = 2 * Math.sin(Math.PI * Math.min(0.22, hertz / this.rate));
		this.low += f * this.band;
		const high = input - this.low - this.band / q;
		this.band += f * high;
		return { low: this.low, band: this.band, high };
	}
}

interface Kit {
	rate: number;
	random: () => number;
}

const noise = ({ random }: Kit): number => random() * 2 - 1;

/** Sale in fretta e scende piano: da 0 a 1, e di nuovo a 0. */
function swell(t: number, attack: number, curve = 2): number {
	if (t <= 0 || t >= 1) return 0;
	return t < attack ? Math.sin(((t / attack) * Math.PI) / 2) : (1 - (t - attack) / (1 - attack)) ** curve;
}

function render(
	kit: Kit,
	seconds: number,
	sample: (time: number, t: number) => number
): Float32Array<ArrayBuffer> {
	const out = new Float32Array(Math.ceil(seconds * kit.rate));
	for (let i = 0; i < out.length; i++) out[i] = sample(i / kit.rate, i / out.length);
	return out;
}

/** Fibre che si spezzano e si piegano: colpetti cortissimi, a caso, tanti quanti ne chiede `density` (al secondo). */
function crackle(kit: Kit, hertz: number): (density: number) => number {
	const filter = new Filter(kit.rate);
	let grain = 0;
	let decay = 0.9;
	let pitch = hertz;
	return (density) => {
		if (kit.random() < density / kit.rate) {
			grain = (0.3 + kit.random() ** 3) * (kit.random() < 0.5 ? -1 : 1);
			decay = Math.exp(-1 / (kit.rate * (0.0004 + 0.0022 * kit.random())));
			pitch = hertz * (0.6 + kit.random());
		}
		grain *= decay;
		return filter.step(grain * noise(kit), pitch, 1.1).band;
	};
}

/** Attrito: un fruscio che prende e molla, come due tele che si sfregano. */
function friction(kit: Kit, roughness: number): (hertz: number, q: number) => number {
	const filter = new Filter(kit.rate);
	const slow = new Filter(kit.rate);
	return (hertz, q) => {
		const grip = Math.min(1, Math.abs(slow.step(noise(kit), roughness, 0.7).low) * 5);
		return filter.step(noise(kit), hertz, q).band * (0.35 + 0.65 * grip);
	};
}

/** Un rumore di questa altezza che si spegne in `seconds`: un colpo è fatto di tre o quattro di questi, e di nessuna nota. */
interface Burst {
	hertz: number;
	seconds: number;
	gain: number;
	at?: number;
}

function bursts(kit: Kit, list: readonly Burst[]): (time: number) => number {
	const filters = list.map(() => new Filter(kit.rate));
	return (time) =>
		list.reduce((sum, { hertz, seconds, gain, at = 0 }, i) => {
			const answer = filters[i]?.step(noise(kit), hertz, 0.62);
			const since = time - at;
			if (!answer || since < 0) return sum;
			// Niente scatto secco: due oggetti morbidi si toccano in un paio di millisecondi.
			const shape = Math.min(1, since / 0.0018) * Math.exp(-since / seconds);
			return sum + answer.band * shape * gain;
		}, 0);
}

/** Tutti alla stessa forza: quanto si sente ognuno lo decide feel.ts. Le punte si arrotondano, non si tagliano. */
function level(samples: Float32Array<ArrayBuffer>, rate: number): Float32Array<ArrayBuffer> {
	const window = Math.floor(rate * 0.02);
	let loudest = 0;
	let sum = 0;
	for (let i = 0; i < samples.length; i++) {
		sum += (samples[i] ?? 0) ** 2 - (samples[i - window] ?? 0) ** 2;
		loudest = Math.max(loudest, sum / window);
	}
	const gain = loudest > 0 ? LEVEL / Math.sqrt(loudest) : 0;
	return samples.map((sample) => Math.tanh(sample * gain * 0.9) / 0.9);
}

const LEVEL = 0.2;

function page(kit: Kit, seconds: number, strength: number): Float32Array<ArrayBuffer> {
	const air = new Filter(kit.rate);
	const flutter = new Filter(kit.rate);
	const fibres = crackle(kit, 2700);
	const lay = new Filter(kit.rate);
	return render(kit, seconds, (_, t) => {
		const body = swell(t, 0.28, 1.7);
		// L'aria sotto il foglio non è costante: il foglio vibra.
		const shake = 0.45 + 0.55 * Math.min(1, Math.abs(flutter.step(noise(kit), 34, 0.8).low) * 7);
		const rush = air.step(noise(kit), 600 + 1900 * Math.sin(Math.PI * t), 0.6).band * body * shake * 0.6;
		const crisp = fibres(520 * body) * body * 1.5;
		// Alla fine si posa: un soffio basso e breve.
		const rest = swell((t - 0.74) / 0.22, 0.1, 2.4);
		return (rush + crisp + lay.step(noise(kit), 620, 0.8).low * rest * 0.5) * strength;
	});
}

/** Tela su tela: un libro che si sfila o si infila. `into`: si stringe, e alla fine si ferma. */
function rub(kit: Kit, seconds: number, strength: number, into: boolean): Float32Array<ArrayBuffer> {
	const cloth = friction(kit, 90);
	const fibres = crackle(kit, 2600);
	return render(kit, seconds, (_, t) => {
		const push = into
			? Math.sin(Math.PI * Math.min(1, t * 1.02)) ** 0.7 * (0.5 + 0.5 * t)
			: swell(t, 0.2, 1.4);
		const hertz = into ? 1900 - 700 * t : 1500 + 900 * t;
		return (cloth(hertz, 0.55) * 0.62 + fibres(130 * push) * 0.5) * push * strength;
	});
}

/** Il libro tocca il ripiano: cartone e carta sul legno massiccio. */
function onWood(kit: Kit, strength: number, heavy: number): Float32Array<ArrayBuffer> {
	const low = 1.2 - 0.4 * heavy;
	// Il piede tocca, poi l'altro spigolo: due contatti vicinissimi, e le pagine dentro che si assestano.
	const second = 0.024 + 0.016 * kit.random();
	const hit = bursts(kit, [
		{ hertz: 230 * low, seconds: 0.018, gain: 0.75 + 0.35 * heavy },
		{ hertz: 430 * low, seconds: 0.016, gain: 0.8 },
		{ hertz: 1150 * low, seconds: 0.007, gain: 0.42 },
		{ hertz: 2900, seconds: 0.004, gain: 0.16 },
		{ hertz: 380 * low, seconds: 0.012, gain: 0.3, at: second },
		{ hertz: 2100, seconds: 0.03, gain: 0.07, at: 0.006 }
	]);
	return render(kit, 0.2, (time) => hit(time) * strength);
}

/** La copertina che batte sulle pagine: aria che esce, cartone su carta. */
function clap(kit: Kit): Float32Array<ArrayBuffer> {
	const puff = new Filter(kit.rate);
	const hit = bursts(kit, [
		{ hertz: 280, seconds: 0.016, gain: 0.7 },
		{ hertz: 620, seconds: 0.013, gain: 0.75 },
		{ hertz: 1700, seconds: 0.008, gain: 0.45 },
		{ hertz: 3600, seconds: 0.016, gain: 0.1 }
	]);
	return render(kit, 0.26, (time) => {
		// Prima l'aria che scappa tra le pagine, poi il cartone.
		const air = puff.step(noise(kit), 1300 * Math.exp(-time / 0.09) + 260, 0.6).band;
		const breath = Math.min(1, time / 0.03) * Math.exp(-Math.max(0, time - 0.03) / 0.04);
		return air * breath * 0.28 + (time > 0.03 ? hit(time - 0.03) : 0);
	});
}

/** La cerniera di tela che cede: pochi scricchiolii lenti, poi la carta. */
function hinge(kit: Kit): Float32Array<ArrayBuffer> {
	const cloth = friction(kit, 28);
	const creak = crackle(kit, 1500);
	return render(kit, 0.62, (_, t) => {
		const pull = swell(t, 0.35, 1.5);
		return (cloth(760 + 500 * t, 0.8) * 0.3 + creak(70 * pull) * 0.75) * pull * 0.8;
	});
}

/** In mano: il palmo che prende la tela, quasi niente. */
function palm(kit: Kit): Float32Array<ArrayBuffer> {
	const soft = new Filter(kit.rate);
	const fibres = crackle(kit, 2200);
	return render(kit, 0.2, (time, t) => {
		const touch =
			soft.step(noise(kit), 700, 0.6).band * Math.min(1, time / 0.004) * Math.exp(-time / 0.022) * 0.5;
		return touch + fibres(160) * swell(t, 0.1, 2) * 0.25;
	});
}

/** Un minuto di scaffale che scorre, da ripetere: tela e legno, senza inizio né fine. */
export function rolling(rate: number, random: () => number): Float32Array<ArrayBuffer> {
	const kit: Kit = { rate, random };
	const cloth = friction(kit, 60);
	const fibres = crackle(kit, 1900);
	const seconds = 2.4;
	const blend = 0.3;
	const raw = render(kit, seconds + blend, () => cloth(1100, 0.5) * 0.55 + fibres(60) * 0.4);
	// La coda si fonde con l'inizio: ripetendolo non si sente la giunta.
	const length = Math.floor(seconds * rate);
	const tail = raw.length - length;
	for (let i = 0; i < tail; i++) {
		const t = i / tail;
		raw[i] = (raw[i] ?? 0) * Math.sqrt(t) + (raw[length + i] ?? 0) * Math.sqrt(1 - t);
	}
	return raw.slice(0, length);
}

/** `heavy`: 0 un libro sottile, 1 uno spesso. */
export function synthesize(
	what: BookEvent,
	heavy: number,
	rate: number,
	random: () => number
): Float32Array<ArrayBuffer> {
	return level(raw(what, heavy, { rate, random }), rate);
}

function raw(what: BookEvent, heavy: number, kit: Kit): Float32Array<ArrayBuffer> {
	switch (what) {
		case 'lift':
			return rub(kit, 0.34, 0.75, false);
		case 'slide':
			return rub(kit, 0.46, 1, true);
		case 'home':
			return onWood(kit, 0.9, heavy);
		case 'thud':
			return onWood(kit, 0.62, heavy);
		case 'land':
			return palm(kit);
		case 'open':
			return hinge(kit);
		case 'shut':
			return clap(kit);
		case 'riffle':
			return page(kit, 0.16, 0.75);
		case 'page':
			return page(kit, 0.46, 1);
	}
}

/** L'eco di una stanza con i libri: corta e scura, perché la carta la assorbe. */
export function room(rate: number, random: () => number): Float32Array<ArrayBuffer> {
	const kit: Kit = { rate, random };
	const walls = new Filter(rate);
	return render(
		kit,
		0.42,
		(time) => walls.step(noise(kit), 2400 * Math.exp(-time / 0.16) + 300, 0.7).low * Math.exp(-time / 0.075)
	);
}
