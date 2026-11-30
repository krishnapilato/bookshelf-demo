/**
 * Genera il catalogo finto da 10.000 libri: i 36 libri scritti a mano (mock/curated.json)
 * più libri inventati con un seme fisso, così ogni esecuzione produce lo stesso file.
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

const FIRST_NAMES = [
	'Ada',
	'Agnese',
	'Alberto',
	'Alda',
	'Amedeo',
	'Anna',
	'Arturo',
	'Beatrice',
	'Bruno',
	'Carla',
	'Cesare',
	'Chiara',
	'Dario',
	'Delia',
	'Elena',
	'Enzo',
	'Fausto',
	'Franca',
	'Gemma',
	'Giorgio',
	'Grazia',
	'Guido',
	'Ilaria',
	'Irene',
	'Lea',
	'Leone',
	'Livia',
	'Marco',
	'Marta',
	'Nadia',
	'Nino',
	'Olga',
	'Ottavio',
	'Paola',
	'Piero',
	'Rita',
	'Rocco',
	'Sara',
	'Silvio',
	'Tina',
	'Ugo',
	'Vera',
	'Walter',
	'Zeno'
];
const SURNAMES = [
	'Albani',
	'Arditi',
	'Barbieri',
	'Bellini',
	'Bonfanti',
	'Caputo',
	'Castelli',
	'Colombo',
	'Conti',
	'Dalla Via',
	'De Santis',
	'Donati',
	'Esposito',
	'Fabbri',
	'Ferri',
	'Gallo',
	'Galli',
	'Gatti',
	'Greco',
	'Guerra',
	'Iacono',
	'Jannelli',
	'Lombardi',
	'Longo',
	'Mancini',
	'Marchi',
	'Mariani',
	'Monti',
	'Negri',
	'Neri',
	'Orlando',
	'Palumbo',
	'Pellegrini',
	'Pozzi',
	'Quaranta',
	'Rinaldi',
	'Rizzo',
	'Russo',
	'Sala',
	'Santoro',
	'Serra',
	'Testa',
	'Valentini',
	'Vitale',
	'Zanetti',
	'Zucca'
];
const PLACES = [
	'Valverde',
	'Voghera',
	'Casei Gerola',
	'Lomellina',
	'Pontecurone',
	'Sale',
	'Isola Sant’Antonio',
	'Castelnuovo',
	'Valle Scrivia',
	'Oltrepò',
	'Cornale',
	'Molino dei Torti',
	'Alluvioni',
	'Mezzana Bigli'
];
const NOUNS = [
	'giardino',
	'fiume',
	'mulino',
	'campanile',
	'quaderno',
	'cortile',
	'ponte',
	'raccolto',
	'vento',
	'orto',
	'silenzio',
	'treno',
	'confine',
	'sentiero',
	'inverno',
	'pozzo',
	'granaio',
	'lume'
];
const FEMININE = [
	'casa',
	'nebbia',
	'risaia',
	'promessa',
	'stagione',
	'fornace',
	'cascina',
	'lettera',
	'piazza'
];
const TITLES: ((place: string) => string)[] = [
	(p) => `Il ${pick(NOUNS)} di ${p}`,
	(p) => `La ${pick(FEMININE)} di ${p}`,
	(p) => `Ritorno a ${p}`,
	(p) => `Lettere da ${p}`,
	() => `Il ${pick(NOUNS)} e la ${pick(FEMININE)}`,
	() => `Storia di un ${pick(NOUNS)}`,
	() => `Gli anni del ${pick(NOUNS)}`,
	(p) => `Cronache di ${p}`,
	() => `Ultima ${pick(FEMININE)}`
];
const GENRES = ['Narrativa', 'Narrativa', 'Narrativa', 'Storia', 'Natura', 'Cucina', 'Tradizioni'] as const;

const curated = JSON.parse(readFileSync(CURATED, 'utf8')) as unknown[];
const generated = Array.from({ length: TOTAL - curated.length }, (_, i) => ({
	id: `g-${String(i + 1).padStart(5, '0')}`,
	title: pick(TITLES)(pick(PLACES)),
	author: `${pick(FIRST_NAMES)} ${pick(SURNAMES)}`,
	genre: pick(GENRES),
	year: 1950 + Math.floor(random() * 77),
	dueBack: random() < 0.18 ? isoDay(TODAY + (2 + Math.floor(random() * 40)) * DAY) : null,
	addedAt: isoDay(TODAY - Math.floor(random() * 4000) * DAY - 7 * DAY),
	recommended: random() < 0.06
}));

const lines = [...curated, ...generated].map((book) => `\t${JSON.stringify(book)}`);
writeFileSync(OUTPUT, `[\n${lines.join(',\n')}\n]\n`);
process.stdout.write(`Catalogo finto: ${String(lines.length)} libri in ${OUTPUT}\n`);
