import { expect, type Locator, type Page } from '@playwright/test';

export const ORIGIN = 'http://localhost:4173';
export const OPENING_BOOKS = 50;
export const PAGE_SIZE = 48;

export function shelf(page: Page): Locator {
	return page.getByRole('region', { name: 'Shelf' });
}

export function spines(page: Page): Locator {
	return shelf(page).getByRole('button');
}

export function spine(page: Page, title: string): Locator {
	return shelf(page).getByRole('button', { name: new RegExp(`^${title},`) });
}

export function bookDialog(page: Page): Locator {
	return page.getByRole('dialog');
}

/** Searches for a title like a reader would and returns the matching spine. */
export async function findBook(page: Page, title: string): Promise<Locator> {
	await page.goto(`/?q=${encodeURIComponent(title)}`);
	return spine(page, title);
}

export async function chooseFilter(page: Page, filter: string, value: string): Promise<void> {
	// Clicks before hydration do not open the menu; retry until it is open.
	const trigger = page.getByRole('button', { name: /^Filters:/ });
	await expect(async () => {
		if ((await trigger.getAttribute('aria-expanded')) !== 'true') await trigger.click();
		await expect(trigger).toHaveAttribute('aria-expanded', 'true', { timeout: 500 });
	}).toPass();
	await page.getByRole('menuitem', { name: new RegExp(filter) }).click();
	await page.getByRole('menuitemradio', { name: value }).click();
}

/** Waits for finite animations and transitions to end, so contrast is checked on a still page. */
export async function settled(page: Page): Promise<void> {
	await page.waitForFunction(() =>
		document
			.getAnimations()
			.every(
				(animation) =>
					animation.playState !== 'running' || animation.effect?.getTiming().iterations === Infinity
			)
	);
}
