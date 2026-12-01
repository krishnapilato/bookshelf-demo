/**
 * Genera il catalogo finto da 10.000 libri: i 36 libri scritti a mano (mock/curated.json) più libri inventati con un seme
 * fisso, così ogni esecuzione produce lo stesso file. Titoli, autori e luoghi sono inventati, e vengono da tutto il mondo.
 * Uso: npm run mock
 */
import { readFileSync, writeFileSync } from 'node:fs';

const TOTAL = 10_000;
const CURATED = 'src/lib/server/mock/curated.json';
const OUTPUT = 'src/lib/server/mock/books.json';
const TODAY = Date.UTC(2026, 10, 24);
const DAY = 86_400_000;

let seed = 20_261_124;
function random(): number {
	seed = (seed + 0x6d2b79f5) | 0;
	let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
	t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
	return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)] as T;
const isoDay = (time: number) => new Date(time).toISOString().slice(0, 10);
const words = (list: string): string[] => list.trim().split(/\s*[,\n]\s*/);

const FIRST_NAMES = words(`
	Adaeze, Aiko, Alasdair, Amara, Anouk, Astrid, Beatrix, Bram, Camille, Carys, Cedric, Clara, Dalia, Declan, Delphine,
	Edmund, Eilidh, Elena, Elif, Emeka, Esther, Farid, Felix, Freya, Gideon, Greta, Hana, Harriet, Hugo, Imogen, Ingrid,
	Isaac, Ivo, Jasper, Johanna, Jonas, Kenji, Kirsten, Lars, Leila, Lucian, Mabel, Magnus, Malika, Marguerite, Mateo,
	Meera, Miriam, Nadia, Naomi, Niamh, Noor, Olive, Oskar, Pascal, Petra, Priya, Rafael, Rosalind, Ruth, Samira, Saskia,
	Silas, Solveig, Stellan, Tamsin, Teodora, Theo, Tobias, Una, Vera, Wilhelmina, Yara, Yusuf, Zora
`);
const SURNAMES = words(`
	Abernathy, Adeyemi, Albright, Aldous, Ashworth, Bakker, Banerjee, Barlow, Beaumont, Bellweather, Blackwood, Brandt,
	Calloway, Castellane, Chowdhury, Coldwell, Crane, Dahl, Delacroix, Devereux, Dunmore, Eastlake, Ekström, Ellery,
	Fairbairn, Farrow, Fenwick, Forsythe, Galloway, Garrick, Greaves, Haddad, Halvorsen, Harcourt, Hartwell, Hollis,
	Ibarra, Ivers, Jansen, Kaplan, Kavanagh, Kimura, Kovac, Lachance, Langford, Larkin, Lindqvist, Lockhart, Maddox,
	Marchetti, Merriweather, Moreau, Nakagawa, Navarro, Northcott, Oakes, Okafor, Osei, Pemberton, Pettigrew, Quill,
	Radcliffe, Ravensworth, Rosenthal, Sandoval, Sinclair, Sørensen, Strand, Tanaka, Thackeray, Thorne, Underhill, Vance,
	Vasquez, Verhoeven, Wainwright, Whitlock, Winterbourne, Yates, Yilmaz, Zeller
`);
const PLACES = words(`
	Alder Bay, Ashcombe, Bellhaven, Blackwater, Briar Hill, Candlewick, Carrow, Castlemere, Cold Harbour, Dunmarrow,
	Eastmoor, Elmsworth, Fairwater, Fernhollow, Glasswater, Greyfriars, Harrowgate Lane, Hollow Cove, Isla Verena, Kestrel Point, Larkmere,
	Lindholm, Marlow Reach, Northfall, Oakhaven, Pellworm, Port Avelin, Quarry Street, Ravensea, Rosmarin, Saltmarsh,
	Santa Lucera, Silverbeck, Skerry Island, Stonebridge, Thornfield Road, Tidewater, Valmora, Westering, Willowmere, Wintersea
`);
const NOUNS = words(`
	archive, atlas, beekeeper, bell, bridge, candle, cartographer, clock, compass, echo, ferry, garden, glassblower, harbour,
	horizon, hour, island, journey, lantern, letter, library, lighthouse, map, meadow, mill, mirror, moon, music, night,
	notebook, orchard, paper, piano, quarry, rain, river, road, room, salt, season, shadow, shore, silence, snow, staircase,
	star, station, storm, tailor, tide, train, valley, violin, voice, wall, watchmaker, well, window, winter, wren
`);
const PLURALS = words(`
	apples, bells, birds, boats, bridges, clocks, gardens, ghosts, houses, islands, keys, lanterns, letters, maps, moths,
	orchards, rivers, rooms, shadows, sparrows, stars, stones, strangers, swallows, tides, trains, voices, walls, windows
`);
const ADJECTIVES = words(`
	Amber, Borrowed, Bright, Broken, Distant, Drowned, Empty, Fallen, Forgotten, Gentle, Golden, Hidden, Hollow, Last,
	Little, Lost, Northern, Other, Painted, Paper, Patient, Quiet, Restless, Salt, Second, Secret, Seventh, Silent, Silver,
	Slow, Small, Stolen, Uncommon, Unfinished, Wandering, White, Wild
`);
const VERBS = words(`
	Began, Belong, Come Home, Fall, Gather, Remember, Return, Sing, Sleep, Wait, Wake, Wander, Were Made
`);
const THOUGHTS = words(`
	Absence, Belonging, Courage, Distance, Doubt, Forgiveness, Grace, Kindness, Memory, Patience, Small Things, Solitude,
	Starting Over, Stillness, Time, Wonder
`);
const TIMES = words(`
	Spring, Summer, Autumn, Winter, April, August, October, November, Midsummer, Sunday, Evening, Morning
`);
const FOODS = words(`
	Almonds, Apples, Bread, Butter, Figs, Honey, Lemons, Mushrooms, Olives, Peppers, Plums, Rice, Saffron, Salt, Smoke, Tea
`);
const CREATURES = words(`
	Bees, Butterflies, Ferns, Foxes, Hedgerows, Herons, Lichens, Moths, Mosses, Oaks, Otters, Owls, Rivers, Seabirds,
	Swifts, Tidepools, Wildflowers, Willows
`);
const SUBJECTS = words(`
	Bookbinding, Bridges, Canals, Clockmaking, Glass, Ink, Lighthouses, Maps, Markets, Paper, Railways, Salt, Silk,
	the Post, Trade Winds, Windmills
`);

const cap = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
const noun = (): string => cap(pick(NOUNS));
const plural = (): string => cap(pick(PLURALS));

/** Due diversi. */
function two(make: () => string): [string, string] {
	const first = make();
	let second = make();
	while (second === first) second = make();
	return [first, second];
}

const STORIES: (() => string)[] = [
	() => `The ${noun()} of ${pick(PLACES)}`,
	() => `The ${pick(ADJECTIVES)} ${noun()}`,
	() => `The ${pick(ADJECTIVES)} ${noun()}`,
	() => `A ${noun()} for ${pick(FIRST_NAMES)}`,
	() => `Letters from ${pick(PLACES)}`,
	() => `Return to ${pick(PLACES)}`,
	() => `Where the ${plural()} ${pick(VERBS)}`,
	() => `${pick(TIMES)} at ${pick(PLACES)}`,
	() => `The ${two(noun).join(' and the ')}`,
	() => `Before the ${noun()}`,
	() => `All the ${pick(ADJECTIVES)} ${plural()}`,
	() => `What the ${noun()} Knew`,
	() => `The Year of the ${noun()}`,
	() => `Beyond ${pick(PLACES)}`,
	() => `${pick(FIRST_NAMES)} and the ${noun()}`,
	() => `A House Full of ${plural()}`,
	() => `Nobody Leaves ${pick(PLACES)}`
];

/** Ogni genere ha i suoi titoli; quelli che non ci sono raccontano storie. Più volte lo stesso: ce ne sono di più. */
const SHELVES: Record<string, (() => string)[]> = {
	Fiction: STORIES,
	Crime: [
		() => `Murder at ${pick(PLACES)}`,
		() => `The ${pick(PLACES)} Inheritance`,
		() => `A Witness in ${pick(PLACES)}`,
		...STORIES.slice(0, 3)
	],
	'Science Fiction': [
		() => `The ${noun()} Protocol`,
		() => `Orbit of ${plural()}`,
		() => `${pick(ADJECTIVES)} Stars`,
		...STORIES.slice(1, 3)
	],
	'Historical Fiction': STORIES,
	Poetry: [
		() => `${pick(TIMES)} Songs`,
		() => `${plural()} in ${pick(TIMES)}`,
		() => `Small Poems about ${pick(THOUGHTS)}`
	],
	History: [
		() => `A Short History of ${pick(SUBJECTS)}`,
		() => `${pick(PLACES)}: A History`,
		() => `The Age of ${pick(SUBJECTS)}`,
		() => `The ${plural()} of ${pick(PLACES)}`
	],
	Biography: [
		() => `${pick(FIRST_NAMES)} ${pick(SURNAMES)}: A Life`,
		() => `The Many Lives of ${pick(FIRST_NAMES)} ${pick(SURNAMES)}`
	],
	Nature: [
		() => `A Field Guide to ${pick(CREATURES)}`,
		() => `The Hidden Life of ${pick(CREATURES)}`,
		() => `${pick(TIMES)} with ${pick(CREATURES)}`
	],
	Philosophy: [() => `On ${pick(THOUGHTS)}`, () => `Notes on ${pick(THOUGHTS)}`],
	Cooking: [
		() => two(() => pick(FOODS)).join(' and '),
		() => `The ${pick(ADJECTIVES)} Kitchen`,
		() => `${pick(TIMES)} Suppers`,
		() => `A Table in ${pick(PLACES)}`
	],
	Travel: [
		() => `Walking to ${pick(PLACES)}`,
		() => `Slow Trains to ${pick(PLACES)}`,
		() => `${pick(TIMES)} on Foot`
	],
	Folklore: [() => `Tales of ${pick(PLACES)}`, () => `The ${noun()} and Other Folk Tales`]
};
const GENRES = [
	...['Fiction', 'Fiction', 'Fiction', 'Crime', 'Science Fiction', 'Historical Fiction', 'Poetry', 'History'],
	...['Biography', 'Nature', 'Philosophy', 'Cooking', 'Travel', 'Folklore']
];

const curated = JSON.parse(readFileSync(CURATED, 'utf8')) as unknown[];
const generated = Array.from({ length: TOTAL - curated.length }, (_, i) => {
	const genre = pick(GENRES);
	return {
		id: `g-${String(i + 1).padStart(5, '0')}`,
		title: pick(SHELVES[genre] ?? STORIES)(),
		author: `${pick(FIRST_NAMES)} ${pick(SURNAMES)}`,
		genre,
		year: 1950 + Math.floor(random() * 77),
		dueBack: random() < 0.18 ? isoDay(TODAY + (2 + Math.floor(random() * 40)) * DAY) : null,
		addedAt: isoDay(TODAY - Math.floor(random() * 4000) * DAY - 7 * DAY),
		recommended: random() < 0.06
	};
});

const lines = [...curated, ...generated].map((book) => `\t${JSON.stringify(book)}`);
writeFileSync(OUTPUT, `[\n${lines.join(',\n')}\n]\n`);
process.stdout.write(`Catalogo finto: ${String(lines.length)} libri in ${OUTPUT}\n`);
