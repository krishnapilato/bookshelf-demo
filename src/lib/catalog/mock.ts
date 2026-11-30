/** Nel catalogo finto ogni libro ha un genere solo, o nessuno: qui prende la forma vera. */
export function withGenres({ genre, ...book }: { genre: string | null }): object {
	return { ...book, genres: genre ? [genre] : [] };
}
