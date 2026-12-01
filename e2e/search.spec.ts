import { expect, test } from '@playwright/test';

test('the search field and the result line fit the screen, even on a small phone', async ({ page }) => {
	await page.setViewportSize({ width: 320, height: 640 });
	await page.goto('/');
	const viewport = page.viewportSize()?.width ?? 0;
	for (const locator of [
		page.getByRole('searchbox', { name: 'Search by title or author' }),
		page.getByText('The latest books to reach the library.')
	]) {
		const box = await locator.boundingBox();
		expect(box?.x).toBeGreaterThanOrEqual(0);
		expect((box?.x ?? 0) + (box?.width ?? Infinity)).toBeLessThanOrEqual(viewport);
	}
});
