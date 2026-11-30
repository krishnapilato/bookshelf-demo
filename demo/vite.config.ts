/**
 * La dimostrazione per GitHub Pages: gli stessi componenti, il catalogo finto, nessun server. `npm run demo` scrive i
 * file in demo/build/.
 */
import { copyFileSync, cpSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Adapter } from '@sveltejs/kit';
import { sveltekit } from '@sveltejs/kit/vite';
import icons from 'unplugin-icons/vite';
import { defineConfig } from 'vite';

const OUT = 'build';

// I file fermi sono quelli del sito, più il catalogo finto: si copiano, così anche `vite dev` li trova.
cpSync('../static', 'static', { recursive: true });
copyFileSync('../src/lib/server/mock/books.json', 'static/books.json');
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
			paths: { base: '/dorso-demo' },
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
