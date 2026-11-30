import nodeAdapter from '@sveltejs/adapter-node';
import vercelAdapter from '@sveltejs/adapter-vercel';
import { sveltekit } from '@sveltejs/kit/vite';
import icons from 'unplugin-icons/vite';
import { defineConfig } from 'vitest/config';

// In produzione solo il catalogo vero: senza Supabase il sito mostrerebbe i libri finti dello sviluppo.
// Meglio una pubblicazione che fallisce.
if (
	process.env['VERCEL_ENV'] === 'production' &&
	!(process.env['SUPABASE_URL'] && process.env['SUPABASE_PUBLISHABLE_KEY'])
) {
	throw new Error(
		'Mancano SUPABASE_URL e SUPABASE_PUBLISHABLE_KEY: il sito non si pubblica con i libri finti.'
	);
}

export default defineConfig({
	// Telefoni e computer dei lettori, anche non recentissimi: il codice resta moderno, il build no.
	build: { target: 'baseline-widely-available' },
	plugins: [
		// Material Symbols Rounded, componenti Svelte in fase di build.
		icons({ compiler: 'svelte' }),
		sveltekit({
			compilerOptions: { runes: true },
			// Vercel imposta VERCEL=1 durante il build. Francoforte: i dati restano nell'Unione Europea.
			adapter: process.env['VERCEL']
				? vercelAdapter({ runtime: 'nodejs26.x', regions: ['fra1'] })
				: nodeAdapter(),
			csp: {
				mode: 'auto',
				directives: {
					'default-src': ['none'],
					'script-src': ['self'],
					'style-src': ['self'],
					// Svelte writes `style="…"` attributes during SSR; attributes cannot run code.
					'style-src-attr': ['unsafe-inline'],
					'img-src': ['self', 'data:'],
					'font-src': ['self'],
					'connect-src': ['self'],
					'manifest-src': ['self'],
					'form-action': ['none'],
					'frame-ancestors': ['none'],
					'base-uri': ['none'],
					'object-src': ['none']
				}
			}
		})
	],
	test: {
		include: ['src/**/*.test.ts'],
		environment: 'node',
		restoreMocks: true
	}
});
