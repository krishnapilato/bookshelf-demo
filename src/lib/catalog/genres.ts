/** Tutti i generi della biblioteca, per famiglia. */
const GENRE_FAMILIES = [
	{
		name: 'Romanzi e racconti',
		genres: [
			'Narrativa',
			'Classici',
			'Avventura',
			'Fantascienza',
			'Fantasy',
			'Gialli',
			'Horror',
			'Romanzi rosa',
			'Romanzi storici'
		]
	},
	{ name: 'Ragazzi e fumetti', genres: ['Ragazzi', 'Fumetti'] },
	{ name: 'Poesia e teatro', genres: ['Poesia', 'Teatro'] },
	{
		name: 'Storia e società',
		genres: ['Storia', 'Biografie', 'Attualità', 'Politica', 'Diritto', 'Economia', 'Tradizioni']
	},
	{
		name: 'Scienza e pensiero',
		genres: ['Scienza', 'Natura', 'Salute', 'Psicologia', 'Filosofia', 'Religione', 'Lingue']
	},
	{ name: 'Arte e tempo libero', genres: ['Arte', 'Musica', 'Cucina', 'Sport', 'Viaggi'] }
] as const;

export interface GenreFamily {
	name: string;
	genres: string[];
}

/** Le famiglie intere; un genere del catalogo che non è in nessuna finisce in fondo, così si può sempre scegliere. */
export function genreFamilies(inUse: readonly string[]): GenreFamily[] {
	const known = new Set<string>(GENRE_FAMILIES.flatMap(({ genres }) => [...genres]));
	const others = inUse.filter((genre) => !known.has(genre));
	const families = GENRE_FAMILIES.map(({ name, genres }) => ({ name, genres: [...genres] as string[] }));
	return others.length > 0 ? [...families, { name: 'Altri', genres: others }] : families;
}
