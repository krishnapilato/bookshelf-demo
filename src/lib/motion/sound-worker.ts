/** I suoni si calcolano qui, fuori dalla pagina: mentre lo fanno, niente rallenta. */
import type { BookEvent } from '#lib/shelf3d/held-book.ts';
import { room, rolling, synthesize } from './sound.ts';

/** Cosa calcolare: un suono, la stanza o lo scorrimento, e con che nome restituirlo. */
export interface SoundOrder {
	key: string;
	what: BookEvent | 'room' | 'rolling';
	heavy: number;
	rate: number;
}

export interface SoundMade {
	key: string;
	samples: Float32Array<ArrayBuffer>;
}

function make({ what, heavy, rate }: SoundOrder): Float32Array<ArrayBuffer> {
	if (what === 'room') return room(rate, Math.random);
	if (what === 'rolling') return rolling(rate, Math.random);
	return synthesize(what, heavy, rate, Math.random);
}

addEventListener('message', ({ data }: MessageEvent<SoundOrder>) => {
	const made: SoundMade = { key: data.key, samples: make(data) };
	postMessage(made, { transfer: [made.samples.buffer] });
});
