interface Room {
	/** Pixels to fill after and before the lead book. */
	ahead: number;
	behind: number;
	/** Rows the list can show. */
	rows: number;
}

/** Returns [first, afterLast]. At the end of the shelf, leftover room is filled with earlier books. */
export function reachFrom(widths: readonly number[], lead: number, room: Room): [number, number] {
	let to = lead;
	let left = room.ahead;
	while (to < widths.length && (left > 0 || to - lead < room.rows)) left -= widths[to++] ?? 0;
	let from = lead;
	left = room.behind + Math.max(0, left);
	while (from > 0 && left > 0) left -= widths[--from] ?? 0;
	return [from, to];
}
