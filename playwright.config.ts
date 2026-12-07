import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
	testDir: 'e2e',
	// Without a GPU the 3D shelf renders on the CPU, so pages become interactive later than on a real phone.
	// Generous timeouts only slow down real failures; they do not hide them.
	expect: { timeout: 10_000 },
	// For the same reason, at most two browsers at a time.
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
