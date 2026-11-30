import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { bookDialog, findBook, settled } from './helpers.ts';

// Il sito è di un ente pubblico: le linee guida AgID chiedono WCAG 2.1 livello AA.
const WCAG_AA = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function violations(page: Page) {
	await settled(page);
	const { violations: found } = await new AxeBuilder({ page }).withTags(WCAG_AA).analyze();
	return found.map(({ id, nodes }) => `${id}: ${nodes.map((node) => node.target.join(' ')).join(', ')}`);
}

test('the catalog meets WCAG 2.1 AA', async ({ page }) => {
	await page.goto('/');
	await expect(page.getByRole('region', { name: 'Scaffale' }).getByRole('button')).not.toHaveCount(0);
	expect(await violations(page)).toStrictEqual([]);
});

test('an open book meets WCAG 2.1 AA', async ({ page }) => {
	await (await findBook(page, 'Il quaderno blu')).click();
	await expect(bookDialog(page)).toBeVisible();
	await page.waitForTimeout(1500);
	expect(await violations(page)).toStrictEqual([]);
});

test('the catalog as a list meets WCAG 2.1 AA', async ({ page }) => {
	await page.goto('/?vista=elenco');
	expect(await violations(page)).toStrictEqual([]);
});

test('the book flies in 3D even when the system asks for reduced motion', async ({ page }) => {
	// Conta i fotogrammi disegnati sul canvas del volo: un libro fermo ne disegna uno, un volo decine.
	await page.addInitScript(() => {
		const counter = { frames: 0 };
		Object.assign(window, { flight: counter });
		const original = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'getContext')?.value as (
			this: HTMLCanvasElement,
			type: string,
			options?: unknown
		) => RenderingContext | null;
		Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
			value(this: HTMLCanvasElement, type: string, options?: unknown) {
				const context = original.call(this, type, options);
				if (this.classList.contains('flight') && context instanceof CanvasRenderingContext2D) {
					const draw = context.drawImage.bind(context) as (...args: unknown[]) => void;
					context.drawImage = (...args: unknown[]) => {
						counter.frames++;
						draw(...args);
					};
				}
				return context;
			}
		});
	});
	await page.emulateMedia({ reducedMotion: 'reduce' });
	const book = await findBook(page, 'Il quaderno blu');
	await expect(page.locator('.books.in-3d')).toBeAttached({ timeout: 15_000 });
	await book.click();

	await expect(bookDialog(page).locator('.slot.three-d')).toBeAttached();
	const frames = () =>
		page.evaluate(() => (window as unknown as { flight: { frames: number } }).flight.frames);
	await expect.poll(frames, { timeout: 5_000 }).toBeGreaterThan(5);
});
