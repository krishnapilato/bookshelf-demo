/** Logs a non-fatal failure (no WebGL, a model that failed to load). The only place that writes to the console. */
export function report(where: string, error: unknown): void {
	console.warn(`[bookshelf] ${where}:`, error);
}
