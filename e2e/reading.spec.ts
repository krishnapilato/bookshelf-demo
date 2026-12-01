import { expect, test, type Locator, type Page } from '@playwright/test';
import { bookDialog, spines } from './helpers.ts';

/** Il libro è arrivato in mano: solo da qui si può aprire. */
async function inHand(page: Page): Promise<Locator> {
	await expect(page.locator('.tools:not([inert])')).toBeAttached({ timeout: 30_000 });
	return bookDialog(page).getByRole('button', { name: 'Apri il libro' });
}

// Senza scheda grafica il 3D lo disegna il processore: aprire un libro richiede qualche secondo.
test.slow();

test('a tap opens the book, the arrows turn the pages, and Esc puts it back', async ({ page }) => {
	const errors: string[] = [];
	page.on('pageerror', (error) => errors.push(error.message));
	await page.goto('/');
	await expect(page.locator('.books.in-3d')).toBeVisible({ timeout: 20_000 });
	await spines(page).nth(2).click();
	const open = await inHand(page);

	const place = await page.locator('.slot').boundingBox();
	if (!place) throw new Error('il libro non ha un posto');
	await page.mouse.click(place.x + place.width * 0.55, place.y + place.height / 2);
	const spoken = bookDialog(page).locator('[aria-live]');
	await expect(spoken).toContainText('Frontespizio');
	await page.keyboard.press('ArrowRight');
	await expect(spoken).toContainText('Scheda della biblioteca');
	await page.keyboard.press('ArrowLeft');
	await expect(spoken).toContainText('Frontespizio');
	await page.keyboard.press('Home');
	await expect(open).toBeAttached();

	await page.keyboard.press('Escape');
	await expect(bookDialog(page)).toHaveCount(0, { timeout: 20_000 });
	expect(errors).toStrictEqual([]);
});

test('the keyboard opens the book too, and its controls show only then', async ({ page }) => {
	await page.goto('/');
	await expect(page.locator('.books.in-3d')).toBeVisible({ timeout: 20_000 });
	await spines(page).nth(1).focus();
	await page.keyboard.press('Enter');
	const open = await inHand(page);
	await open.focus();
	await page.keyboard.press('Enter');
	await expect(bookDialog(page).getByRole('button', { name: 'Chiudi il libro' })).toBeAttached();
	await bookDialog(page).getByRole('button', { name: 'Pagina dopo' }).press('Enter');
	await expect(bookDialog(page).locator('[aria-live]')).toContainText('Ex libris');
});

test('an open book has its own address: the back button closes it, and the link opens it', async ({
	page
}) => {
	await page.goto('/');
	await expect(page.locator('.books.in-3d')).toBeVisible({ timeout: 20_000 });
	await spines(page).nth(2).click();
	await inHand(page);
	await expect(page).toHaveURL(/libro=/);
	const link = page.url();
	const title = await bookDialog(page).getByRole('heading').textContent();
	await page.goBack();
	await expect(bookDialog(page)).toHaveCount(0, { timeout: 20_000 });
	await expect(page).not.toHaveURL(/libro=/);

	await page.goto(link);
	await inHand(page);
	expect(await bookDialog(page).getByRole('heading').textContent()).toBe(title);
});

test('the next book on the shelf opens without going back to it', async ({ page }) => {
	await page.goto('/');
	await expect(page.locator('.books.in-3d')).toBeVisible({ timeout: 20_000 });
	await spines(page).nth(1).click();
	await inHand(page);
	const first = await bookDialog(page).getByRole('heading').textContent();
	await page.keyboard.press('PageDown');
	await expect(bookDialog(page).getByRole('heading')).not.toHaveText(first ?? '', { timeout: 20_000 });
	await inHand(page);
	await expect(page).toHaveURL(/libro=/);
});

test('the close button is on top of everything, whether the book is open or not', async ({
	page
}, testInfo) => {
	test.skip(testInfo.project.name !== 'mobile', 'il pulsante si vede dove si tocca');
	for (const opened of [false, true]) {
		await page.goto('/');
		await expect(page.locator('.books.in-3d')).toBeVisible({ timeout: 20_000 });
		await spines(page).nth(1).tap();
		await inHand(page);
		if (opened) {
			const place = await page.locator('.slot').boundingBox();
			if (!place) throw new Error('il libro non ha un posto');
			await page.touchscreen.tap(place.x + place.width / 2, place.y + place.height / 2);
			await expect(bookDialog(page).locator('[aria-live]')).toContainText('Frontespizio');
		}
		// Un tocco vero, dove sta il pulsante: se qualcosa lo copre, lo riceve quello.
		const close = await bookDialog(page).getByRole('button', { name: 'Chiudi la scheda' }).boundingBox();
		if (!close) throw new Error('il pulsante non si vede');
		await page.touchscreen.tap(close.x + close.width / 2, close.y + close.height / 2);
		await expect(bookDialog(page)).toHaveCount(0, { timeout: 25_000 });
	}
});
