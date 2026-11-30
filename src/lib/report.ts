/**
 * Un guasto che non ferma la pagina (niente WebGL, un modello che non arriva): chi legge vede la versione semplice,
 * chi mantiene trova nella console dove è successo e perché. Unico punto del sito che scrive nella console.
 */
export function report(where: string, error: unknown): void {
	console.warn(`[dorso] ${where}:`, error);
}
