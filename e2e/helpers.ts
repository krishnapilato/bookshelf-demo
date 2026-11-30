import { expect, type Locator, type Page } from '@playwright/test';

export const ORIGIN = 'http://localhost:4173';
export const OPENING_BOOKS = 50;
export const PAGE_SIZE = 48;

export function shelf(page: Page): Locator {
	return page.getByRole('region', { name: 'Scaffale' });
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

/** Come farebbe un lettore: cerca il titolo e restituisce il dorso trovato. */
export async function findBook(page: Page, title: string): Promise<Locator> {
	await page.goto(`/?q=${encodeURIComponent(title)}`);
	return spine(page, title);
}

export async function chooseFilter(page: Page, filter: string, value: string): Promise<void> {
	// Un clic arrivato prima che la pagina sia pronta non apre il menu: si riprova finché risulta aperto.
	const trigger = page.getByRole('button', { name: /^Filtri:/ });
	await expect(async () => {
		if ((await trigger.getAttribute('aria-expanded')) !== 'true') await trigger.click();
		await expect(trigger).toHaveAttribute('aria-expanded', 'true', { timeout: 500 });
	}).toPass();
	await page.getByRole('menuitem', { name: new RegExp(filter) }).click();
	await page.getByRole('menuitemradio', { name: value }).click();
}

/**
 * Aspetta che finiscano entrate e transizioni (non quelle infinite): contrasto e testi si controllano a pagina
 * ferma, non a metà dissolvenza.
 */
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
