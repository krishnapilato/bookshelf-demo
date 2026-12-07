/** Mock books carry a single `genre`; this turns it into the real `genres` array. */
export function withGenres({ genre, ...book }: { genre: string | null }): object {
	return { ...book, genres: genre ? [genre] : [] };
}
