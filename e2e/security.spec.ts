import { expect, test } from '@playwright/test';
import { bookDialog, ORIGIN, spine } from './helpers.ts';

test('every page is served with a strict Content Security Policy', async ({ request }) => {
	for (const path of ['/', '/?view=list']) {
		const csp = (await request.get(path)).headers()['content-security-policy'] ?? '';
		expect(csp, path).toContain("default-src 'none'");
		expect(csp, path).toContain("frame-ancestors 'none'");
		expect(csp, path).toContain("base-uri 'none'");
		expect(csp, path).toContain("form-action 'none'");
		expect(csp, path).toMatch(/script-src 'self' ('nonce-|'sha256-)/);
		expect(csp, path).not.toMatch(/script-src[^;]*'unsafe-(inline|eval)'/);
	}
});

test('a full visit triggers no CSP violation, no third-party request and no cookie', async ({
	page,
	context
}) => {
	const violations: string[] = [];
	const foreignRequests: string[] = [];
	page.on('console', (message) => {
		if (/Content Security Policy/i.test(message.text())) violations.push(message.text());
	});
	page.on('request', (request) => {
		const { origin, protocol } = new URL(request.url());
		if (origin !== ORIGIN && protocol !== 'data:') foreignRequests.push(request.url());
	});

	await page.goto('/');
	await page.getByRole('searchbox').fill('room above the harbour');
	await spine(page, 'A Room above the Harbour').click();
	await expect(bookDialog(page)).toBeVisible();
	await page.waitForTimeout(1500);
	await page.goto('/?view=list');

	expect(violations).toStrictEqual([]);
	expect(foreignRequests).toStrictEqual([]);
	expect(await context.cookies()).toStrictEqual([]);
});

test('the site cannot be framed and does not leak the full URL to other sites', async ({ request }) => {
	const headers = (await request.get('/')).headers();
	expect(headers['x-frame-options']).toBe('DENY');
	expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
	expect(headers['x-content-type-options']).toBe('nosniff');
	expect(headers['cross-origin-opener-policy']).toBe('same-origin');
});

test('methods the site never uses are refused', async ({ request }) => {
	const sameSite = { headers: { origin: ORIGIN } };
	expect((await request.post('/?/prenota', { ...sameSite, form: { name: 'Maria' } })).status()).toBe(405);
	expect((await request.put('/', sameSite)).status()).toBe(405);
	expect((await request.delete('/', sameSite)).status()).toBe(405);
	expect((await request.put('/')).status(), 'without an origin, CSRF protection blocks first').toBe(403);
});

test('there is nowhere to reserve: the old pages are gone', async ({ page, request }) => {
	for (const path of ['/prenotazione', '/prenotazione/ABCD2345', '/privacy']) {
		expect((await request.get(path)).status(), path).toBe(404);
	}
	await page.goto('/');
	await expect(page.getByText(/reserv|privacy/i)).toHaveCount(0);
});

const HOSTILE = [
	'<script>window.owned=1</script>',
	'"><img src=x onerror="window.owned=1">',
	'</title><svg onload=window.owned=1>',
	'javascript:window.owned=1',
	"' OR 1=1;--",
	'%0d%0aSet-Cookie:a=b',
	'__proto__',
	'(a+)+$',
	'a'.repeat(300)
];

test('whatever arrives from the address or the field stays text: nothing runs, nothing leaves', async ({
	page,
	context
}) => {
	const trouble: string[] = [];
	page.on('dialog', (dialog) => {
		trouble.push(dialog.message());
		void dialog.dismiss();
	});
	page.on('pageerror', (error) => trouble.push(error.message));
	page.on('request', (request) => {
		const { origin, protocol } = new URL(request.url());
		if (origin !== ORIGIN && protocol !== 'data:') trouble.push(request.url());
	});
	const owned = () =>
		page.evaluate(() => 'owned' in window || document.querySelector('main img:not(.icon-btn img)') !== null);
	for (const value of HOSTILE) {
		const sent = encodeURIComponent(value);
		await page.goto(`/?q=${sent}&genre=${sent}&letter=${sent}&year=${sent}&view=list&${sent}=1`);
		await expect(page.getByRole('searchbox')).toHaveValue(value.slice(0, 80));
		expect(await owned(), value).toBe(false);
	}
	for (const value of HOSTILE) {
		await page.getByRole('searchbox').fill(value);
		await page.waitForTimeout(400);
		expect(await owned(), value).toBe(false);
		expect(new URL(page.url()).origin).toBe(ORIGIN);
	}
	expect(trouble).toStrictEqual([]);
	expect(await context.cookies()).toStrictEqual([]);
});
