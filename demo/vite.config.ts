/**
 * La dimostrazione per GitHub Pages: gli stessi componenti, il catalogo finto, nessun server. `npm run demo` scrive i
 * file in demo/build/.
 */
import { copyFileSync, cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Adapter } from '@sveltejs/kit';
import { sveltekit } from '@sveltejs/kit/vite';
import icons from 'unplugin-icons/vite';
import * as v from 'valibot';
import { defineConfig } from 'vite';
import { withGenres } from '../src/lib/catalog/mock.ts';
import { indexBooks } from '../src/lib/catalog/search.ts';
import { bookSchema } from '../src/lib/catalog/types.ts';

const OUT = 'build';

// I file fermi sono quelli del sito, più il catalogo finto: si copiano, così anche `vite dev` li trova.
cpSync('../static', 'static', { recursive: true });
copyFileSync('../src/lib/server/mock/books.json', 'static/books.json');
// Il primo scaffale, a parte: chi apre la pagina non aspetta tutto il catalogo.
const mock = JSON.parse(readFileSync('static/books.json', 'utf8')) as { genre: string | null }[];
const { newest, letters, genres } = indexBooks(v.parse(v.array(bookSchema), mock.map(withGenres)));
writeFileSync('static/opening.json', JSON.stringify({ books: newest, letters, genres }));
// L'immagine che LinkedIn e gli altri mostrano accanto al link.
copyFileSync('anteprima.png', 'static/anteprima.png');

const pages: Adapter = {
	name: 'github-pages',
	adapt(builder) {
		rmSync(OUT, { recursive: true, force: true });
		builder.writeClient(OUT);
		builder.writePrerendered(OUT);
		// GitHub Pages salterebbe le cartelle che cominciano con un trattino basso.
		writeFileSync(`${OUT}/.nojekyll`, '');
	}
};

export default defineConfig({
	build: { target: 'baseline-widely-available' },
	resolve: {
		alias: { '#lib/catalog/next-page.ts': fileURLToPath(new URL('src/next-page.ts', import.meta.url)) }
	},
	plugins: [
		icons({ compiler: 'svelte' }),
		sveltekit({
			compilerOptions: { runes: true },
			adapter: pages,
			prerender: { crawl: false, entries: ['/'] },
			// L'indirizzo su Pages: /nome-del-repository.
			paths: { base: '/bookshelf-demo' },
			csp: {
				mode: 'hash',
				directives: {
					'default-src': ['none'],
					'script-src': ['self'],
					'style-src': ['self'],
					'style-src-attr': ['unsafe-inline'],
					'img-src': ['self', 'data:'],
					'font-src': ['self'],
					'connect-src': ['self'],
					'form-action': ['none'],
					'base-uri': ['none'],
					'object-src': ['none']
				}
			}
		})
	]
});
