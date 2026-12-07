import nodeAdapter from '@sveltejs/adapter-node';
import vercelAdapter from '@sveltejs/adapter-vercel';
import { sveltekit } from '@sveltejs/kit/vite';
import icons from 'unplugin-icons/vite';
import { defineConfig } from 'vitest/config';

// Fail the production build rather than ship the mock catalog.
if (
	process.env['VERCEL_ENV'] === 'production' &&
	!(process.env['SUPABASE_URL'] && process.env['SUPABASE_PUBLISHABLE_KEY'])
) {
	throw new Error(
		'SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY are missing: refusing to publish the mock catalog.'
	);
}

export default defineConfig({
	// Transpile for older devices; the source stays modern.
	build: { target: 'baseline-widely-available' },
	plugins: [
		// Material Symbols Rounded as Svelte components at build time.
		icons({ compiler: 'svelte' }),
		sveltekit({
			compilerOptions: { runes: true },
			// Vercel sets VERCEL=1 at build time. Frankfurt keeps data in the EU.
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
