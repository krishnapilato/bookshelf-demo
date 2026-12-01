import { TEXT } from '#lib/text.ts';

/** Tutti i generi della biblioteca, per famiglia. */
const GENRE_FAMILIES = [
	{
		name: 'Novels and stories',
		genres: [
			'Fiction',
			'Classics',
			'Adventure',
			'Science Fiction',
			'Fantasy',
			'Crime',
			'Horror',
			'Romance',
			'Historical Fiction'
		]
	},
	{ name: 'Young readers and comics', genres: ['Children', 'Comics'] },
	{ name: 'Poetry and drama', genres: ['Poetry', 'Drama'] },
	{
		name: 'History and society',
		genres: ['History', 'Biography', 'Current Affairs', 'Politics', 'Law', 'Economics', 'Folklore']
	},
	{
		name: 'Science and thought',
		genres: ['Science', 'Nature', 'Health', 'Psychology', 'Philosophy', 'Religion', 'Languages']
	},
	{ name: 'Arts and leisure', genres: ['Art', 'Music', 'Cooking', 'Sport', 'Travel'] }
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
	return others.length > 0 ? [...families, { name: TEXT.filters.otherGenres, genres: others }] : families;
}
