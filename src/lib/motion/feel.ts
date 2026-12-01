/**
 * Ciò che si sente: i suoni di sound.ts messi nello spazio, dove il libro si trova, e un colpo leggero sotto il dito
 * dove il telefono vibra.
 */
import type { BookEvent, Felt } from '#lib/shelf3d/held-book.ts';
import type { SoundMade, SoundOrder } from './sound-worker.ts';

/** Vibrazione in millisecondi: solo dove qualcosa tocca qualcos'altro. */
const BUZZ: Partial<Record<BookEvent, number>> = { land: 8, shut: 13, page: 5, home: 16 };
/** Quanto forte, tra loro: in una stanza vera un libro che si posa copre una pagina. */
const LOUD: Record<BookEvent, number> = {
	lift: 0.3,
	land: 0.16,
	open: 0.24,
	shut: 0.62,
	page: 0.5,
	riffle: 0.32,
	slide: 0.4,
	home: 0.8,
	thud: 0.5
};
const ALL: readonly BookEvent[] = ['lift', 'slide', 'home', 'thud', 'land', 'open', 'shut', 'riffle', 'page'];
/** Ogni suono in tre versioni: nessuna pagina suona come quella prima. */
const VARIANTS = 3;
const WEIGHTS = [0, 1] as const;
const RATE = 48_000;
/** Quanta stanza si sente attorno al suono. */
const WET = 0.2;
/** Più colpi di così nello stesso istante sono un solo rumore. */
const MAX_THUDS_PER_100MS = 4;
/** Il fruscio dello scorrimento: pixel al secondo a cui si sente tutto, e quanto forte. */
const ROLL_FULL = 5200;
const ROLL_LOUD = 0.2;

const keyOf = (what: BookEvent, heavy: number, variant: number): string => [what, heavy, variant].join();

class Sound {
	private context: AudioContext | null = null;
	private out: AudioNode | null = null;
	private readonly buffers = new Map<string, AudioBuffer>();
	private walls: ConvolverNode | null = null;
	private roll: { gain: GainNode; filter: BiquadFilterNode } | null = null;
	private recent: number[] = [];

	/** Tutti i suoni, calcolati fuori dalla pagina prima che servano. */
	prepare(): void {
		const worker = new Worker(new URL('./sound-worker.ts', import.meta.url), { type: 'module' });
		const orders: SoundOrder[] = [
			{ key: 'room', what: 'room', heavy: 0, rate: RATE },
			{ key: 'rolling', what: 'rolling', heavy: 0, rate: RATE }
		];
		for (let variant = 0; variant < VARIANTS; variant++)
			for (const what of ALL)
				for (const heavy of WEIGHTS)
					orders.push({ key: keyOf(what, heavy, variant), what, heavy, rate: RATE });
		let left = orders.length;
		worker.addEventListener('message', ({ data }: MessageEvent<SoundMade>) => {
			const buffer = new AudioBuffer({ length: data.samples.length, sampleRate: RATE });
			buffer.copyToChannel(data.samples, 0);
			this.buffers.set(data.key, buffer);
			if (data.key === 'room' && this.walls) this.walls.buffer = buffer;
			if (--left === 0) worker.terminate();
		});
		for (const order of orders) worker.postMessage(order);
	}

	/** Il browser lascia suonare solo dopo un tocco: qui si accende. */
	wake(): void {
		if (this.context) return;
		const context = new AudioContext();
		this.context = context;
		// Un limitatore: tanti libri insieme non devono mai gracchiare.
		const limit = context.createDynamicsCompressor();
		limit.threshold.value = -14;
		limit.ratio.value = 6;
		limit.connect(context.destination);
		this.walls = context.createConvolver();
		this.walls.buffer = this.buffers.get('room') ?? null;
		const wet = context.createGain();
		wet.gain.value = WET;
		const out = context.createGain();
		out.connect(limit);
		out.connect(this.walls).connect(wet).connect(limit);
		this.out = out;
	}

	private crowded(now: number): boolean {
		this.recent = this.recent.filter((at) => now - at < 0.1);
		if (this.recent.length >= MAX_THUDS_PER_100MS) return true;
		this.recent.push(now);
		return false;
	}

	play(what: BookEvent, { x = 0, heavy = 0.4, force = 1 }: Felt): void {
		const { context, out } = this;
		const variant = Math.floor(Math.random() * VARIANTS);
		const buffer = this.buffers.get(keyOf(what, Math.round(heavy), variant));
		if (!context || !out || !buffer) return;
		if (context.state === 'suspended') void context.resume();
		if (what === 'thud' && this.crowded(context.currentTime)) return;
		const source = context.createBufferSource();
		source.buffer = buffer;
		// Mai due volte uguale: un soffio più alto o più basso, più piano o più forte.
		source.playbackRate.value = 0.94 + Math.random() * 0.12;
		const gain = context.createGain();
		gain.gain.value = LOUD[what] * force * (0.85 + Math.random() * 0.3);
		source.connect(gain).connect(this.place(context, x)).connect(out);
		source.start();
	}

	/** Davanti a chi ascolta, a sinistra o a destra quanto il libro sullo schermo. */
	private place(context: AudioContext, x: number): PannerNode {
		const place = context.createPanner();
		place.panningModel = 'HRTF';
		place.refDistance = 1;
		place.positionX.value = x * 1.25;
		place.positionZ.value = -0.9;
		return place;
	}

	/** Lo scaffale che scorre: più va veloce, più il fruscio è forte e chiaro. `pace` in pixel al secondo. */
	rolling(pace: number): void {
		const { context, out } = this;
		const buffer = this.buffers.get('rolling');
		if (!context || !out || !buffer) return;
		const speed = Math.min(1, Math.abs(pace) / ROLL_FULL);
		if (!this.roll && speed > 0.01) this.roll = this.startRolling(context, out, buffer);
		if (!this.roll) return;
		const now = context.currentTime;
		this.roll.gain.gain.setTargetAtTime(ROLL_LOUD * speed ** 1.3, now, 0.06);
		this.roll.filter.frequency.setTargetAtTime(500 + 4200 * speed, now, 0.08);
	}

	private startRolling(
		context: AudioContext,
		out: AudioNode,
		buffer: AudioBuffer
	): { gain: GainNode; filter: BiquadFilterNode } {
		const source = context.createBufferSource();
		source.buffer = buffer;
		source.loop = true;
		const filter = context.createBiquadFilter();
		filter.type = 'lowpass';
		const gain = context.createGain();
		gain.gain.value = 0;
		source.connect(filter).connect(gain).connect(out);
		source.start();
		return { gain, filter };
	}
}

const sound = new Sound();

/** I suoni si preparano a pagina ferma, e si accendono al primo tocco o tasto. Restituisce come smettere di aspettare. */
export function wakeOnTouch(): () => void {
	let prepared = false;
	const prepare = () => {
		if (!prepared) sound.prepare();
		prepared = true;
	};
	const later = setTimeout(prepare, 1500);
	const wake = () => {
		stop();
		prepare();
		// Accendere l'audio costa al browser decine di millisecondi: al tocco, quando ancora niente si muove.
		sound.wake();
	};
	const stop = () => {
		clearTimeout(later);
		window.removeEventListener('pointerdown', wake, true);
		window.removeEventListener('keydown', wake, true);
	};
	window.addEventListener('pointerdown', wake, true);
	window.addEventListener('keydown', wake, true);
	return stop;
}

/** Qualcosa si è mosso: si sente, e sul telefono si tocca. */
export function feel(what: BookEvent, felt: Felt = {}): void {
	// Il browser lascia suonare e vibrare solo dopo un tocco: chi arriva da un link non ha ancora toccato.
	if (!('userActivation' in navigator) || !navigator.userActivation.hasBeenActive) return;
	sound.play(what, felt);
	const buzz = BUZZ[what];
	if (buzz !== undefined && 'vibrate' in navigator) navigator.vibrate(buzz);
}

/** Lo scaffale scorre, a questa velocità in pixel al secondo. */
export function feelRolling(pace: number): void {
	sound.rolling(pace);
}
