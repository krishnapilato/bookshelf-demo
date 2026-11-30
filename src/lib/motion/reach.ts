/** Quanti libri servono da una parte e dall'altra del primo che si vede: solo conti, provati in reach.test.ts. */
interface Room {
	/** Pixel da riempire dopo il primo libro, e prima. */
	ahead: number;
	behind: number;
	/** Righe che l'elenco può mostrare. */
	rows: number;
}

/** Il primo libro e quello dopo l'ultimo. Alla fine dello scaffale lo spazio che avanza si riempie con quelli prima. */
export function reachFrom(widths: readonly number[], lead: number, room: Room): [number, number] {
	let to = lead;
	let left = room.ahead;
	while (to < widths.length && (left > 0 || to - lead < room.rows)) left -= widths[to++] ?? 0;
	let from = lead;
	left = room.behind + Math.max(0, left);
	while (from > 0 && left > 0) left -= widths[--from] ?? 0;
	return [from, to];
}
