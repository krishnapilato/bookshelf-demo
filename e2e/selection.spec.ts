import { expect, test, type Page } from '@playwright/test';

/** Il browser aprirebbe il menu del tasto destro sull'elemento? */
function menuAllowed(page: Page, selector: string): Promise<boolean> {
	return page
		.locator(selector)
		.first()
		.evaluate((el) => el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })));
}

for (const path of ['/', '/?vista=elenco']) {
	test(`no text selection and no right-click menu on ${path}`, async ({ page }) => {
		await page.goto(path);
		await expect(page.locator('h1')).toBeAttached();
		await expect(async () => {
			expect(await menuAllowed(page, 'h1')).toBe(false);
		}).toPass();
		await page.keyboard.press('ControlOrMeta+a');
		expect(await page.evaluate(() => getSelection()?.toString().trim())).toBe('');
	});
}

test('form fields keep selection and the right-click menu, to paste and correct', async ({ page }) => {
	await page.goto('/');
	const search = page.getByRole('searchbox');
	await search.fill('giardino');
	expect(await menuAllowed(page, 'input[name="q"]')).toBe(true);
	await search.selectText();
	expect(
		await search.evaluate((el: HTMLInputElement) => (el.selectionEnd ?? 0) - (el.selectionStart ?? 0))
	).toBe(8);
});
