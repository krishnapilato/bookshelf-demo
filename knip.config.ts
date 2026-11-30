import type { KnipConfig } from 'knip';

export default {
	entry: [
		'src/env.ts',
		'scripts/*.ts',
		'e2e/**/*.ts',
		'demo/vite.config.ts',
		'demo/src/next-page.ts',
		'demo/src/routes/*.{ts,svelte}'
	],
	project: ['src/**/*.{ts,svelte}', 'scripts/*.ts', 'e2e/**/*.ts', 'demo/src/**/*.{ts,svelte}']
} satisfies KnipConfig;
