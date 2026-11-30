import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
	testDir: 'e2e',
	// Senza scheda grafica lo scaffale 3D lo disegna il processore: con più browser in parallelo la pagina
	// diventa interattiva più tardi che su un telefono vero. Un controllo che fallisce fallisce comunque.
	expect: { timeout: 10_000 },
	// Per lo stesso motivo al massimo due browser alla volta: più di così si contendono il processore.
	workers: 2,
	fullyParallel: true,
	forbidOnly: Boolean(process.env['CI']),
	retries: process.env['CI'] ? 2 : 0,
	reporter: [['list'], ['html', { open: 'never' }]],
	use: {
		baseURL: 'http://localhost:4173',
		trace: 'retain-on-failure',
		locale: 'it-IT'
	},
	webServer: {
		command: 'npm run build && npm run preview',

		port: 4173,
		reuseExistingServer: !process.env['CI']
	},
	projects: [
		{ name: 'desktop', use: { ...devices['Desktop Chrome'] } },
		{ name: 'mobile', use: { ...devices['Pixel 7'] } }
	]
});
