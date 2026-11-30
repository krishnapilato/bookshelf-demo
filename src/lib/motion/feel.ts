/**
 * Ciò che si sente: il suono della carta e del legno, sempre piano, e un colpo leggero sotto il dito dove il telefono
 * vibra. I suoni si calcolano, non si scaricano.
 */
import type { BookEvent } from '#lib/shelf3d/held-book.ts';

/** Vibrazione in millisecondi: solo dove qualcosa tocca qualcos'altro. */
const BUZZ: Partial<Record<BookEvent, number>> = { land: 9, shut: 14, page: 6, home: 18 };

interface Rustle {
	/** Frequenza al centro del fruscio, quanto è largo, quanto dura, quanto forte. */
	pitch: number;
	width: number;
	seconds: number;
	volume: number;
	/** Un tonfo sotto il fruscio, in Hz. */
	thump?: number;
}

const SOUNDS: Record<BookEvent, Rustle> = {
	lift: { pitch: 2400, width: 0.8, seconds: 0.26, volume: 0.05 },
	land: { pitch: 900, width: 0.7, seconds: 0.12, volume: 0.05 },
	open: { pitch: 1500, width: 0.5, seconds: 0.5, volume: 0.07 },
	shut: { pitch: 700, width: 0.5, seconds: 0.2, volume: 0.2, thump: 170 },
	riffle: { pitch: 5200, width: 1.1, seconds: 0.11, volume: 0.075 },
	page: { pitch: 3600, width: 0.6, seconds: 0.34, volume: 0.08 },
	slide: { pitch: 1300, width: 0.35, seconds: 0.42, volume: 0.2 },
	home: { pitch: 620, width: 0.5, seconds: 0.2, volume: 0.26, thump: 150 }
};

class Sound {
	private context: AudioContext | null = null;
	private noise: AudioBuffer | null = null;

	play(feel: BookEvent): void {
		const context = (this.context ??= new AudioContext());
		if (context.state === 'suspended') void context.resume();
		const { width, seconds, volume, thump, ...rustle } = SOUNDS[feel];
		// Nessun fruscio è uguale al precedente: in una raffica si sentono tante pagine, non una ripetuta.
		const pitch = rustle.pitch * (0.85 + Math.random() * 0.3);
		const now = context.currentTime;
		const source = context.createBufferSource();
		source.buffer = this.hiss(context);
		const band = context.createBiquadFilter();
		band.type = 'bandpass';
		band.Q.value = width;
		band.frequency.setValueAtTime(pitch * 0.7, now);
		band.frequency.linearRampToValueAtTime(pitch, now + seconds * 0.4);
		band.frequency.linearRampToValueAtTime(pitch * 0.5, now + seconds);
		source.connect(band).connect(this.envelope(context, volume, seconds));
		source.start(now, Math.random() * 0.5, seconds);
		if (thump !== undefined) this.thump(context, thump, volume);
	}

	private thump(context: AudioContext, hertz: number, volume: number): void {
		const tone = context.createOscillator();
		tone.frequency.setValueAtTime(hertz, context.currentTime);
		tone.frequency.exponentialRampToValueAtTime(hertz * 0.55, context.currentTime + 0.14);
		tone.connect(this.envelope(context, volume * 1.6, 0.15));
		tone.start();
		tone.stop(context.currentTime + 0.16);
	}

	private envelope(context: AudioContext, volume: number, seconds: number): GainNode {
		const gain = context.createGain();
		gain.gain.setValueAtTime(0.0001, context.currentTime);
		gain.gain.exponentialRampToValueAtTime(volume, context.currentTime + seconds * 0.18);
		gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + seconds);
		gain.connect(context.destination);
		return gain;
	}

	private hiss(context: AudioContext): AudioBuffer {
		if (this.noise) return this.noise;
		const noise = context.createBuffer(1, context.sampleRate, context.sampleRate);
		const samples = noise.getChannelData(0);
		for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
		this.noise = noise;
		return noise;
	}
}

const sound = new Sound();

/** Qualcosa si è mosso: si sente, e sul telefono si tocca. */
export function feel(what: BookEvent): void {
	// Il browser lascia suonare e vibrare solo dopo un tocco: chi arriva da un link non ha ancora toccato.
	if (!('userActivation' in navigator) || !navigator.userActivation.hasBeenActive) return;
	sound.play(what);
	const buzz = BUZZ[what];
	if (buzz !== undefined && 'vibrate' in navigator) navigator.vibrate(buzz);
}
