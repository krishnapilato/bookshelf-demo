import { expect, test, type Locator, type Page } from '@playwright/test';
import {
	bookDialog,
	chooseFilter,
	findBook,
	OPENING_BOOKS,
	ORIGIN,
	PAGE_SIZE,
	settled,
	shelf,
	spine,
	spines
} from './helpers.ts';

test('the opening shelf shows the 50 newest books, not the whole catalog', async ({ page }) => {
	await page.goto('/');
	await expect(spines(page)).toHaveCount(OPENING_BOOKS);
	await expect(page.getByText('The latest books to reach the library.')).toBeVisible();
});

test('typing searches the whole catalog and puts the search in the URL', async ({ page }) => {
	await page.goto('/');
	await page.getByRole('searchbox', { name: 'Search by title or author' }).fill('garden at fernhollow');

	await expect(page).toHaveURL(/\?q=garden\+at\+fernhollow$/);
	await expect(page.getByText('1 book found.')).toBeVisible();
	await expect(spines(page)).toHaveCount(1);
	await expect(spine(page, 'The Garden at Fernhollow')).toBeVisible();
});

test('a search with no results invites the visitor to ask', async ({ page }) => {
	await page.goto('/?q=zzzzqqq');
	await expect(page.getByText('No books found. Ask at the desk and we will look for you.')).toBeVisible();
	await expect(spines(page)).toHaveCount(0);
});

test('a shared link opens the same shelf, already filtered by the server', async ({ page }) => {
	await page.goto('/?genre=Cooking&letter=C');
	await expect(page.getByRole('button', { name: 'Filters: Cooking · Authors in C' })).toBeVisible();
	const labels = await spines(page).evaluateAll((els) =>
		els.map((el) => el.getAttribute('aria-label') ?? '')
	);
	expect(labels.length).toBeGreaterThan(0);
	for (const label of labels) expect(label.split(', ')[1]?.split(' ').at(-1)).toMatch(/^C/);
});

test('the shelf never talks about availability: every book on it can be taken home', async ({ page }) => {
	await page.goto('/?genre=Cooking&status=On+loan');
	await expect(page.getByRole('button', { name: 'Filters: Cooking' })).toBeVisible();
	await expect(page.getByText(/available|on loan|due back/i)).toHaveCount(0);
	const labels = await spines(page).evaluateAll((els) =>
		els.map((el) => el.getAttribute('aria-label') ?? '')
	);
	for (const label of labels) expect(label).not.toMatch(/available|on loan/i);
});

test('filters change the URL and can be reset back to the opening shelf', async ({ page }) => {
	await page.goto('/');
	await chooseFilter(page, 'Genre', 'Cooking');
	await expect(page).toHaveURL(/genre=Cooking/);
	await expect(page.getByText(/books found/)).toBeVisible();

	await page.getByRole('button', { name: /^Filters:/ }).click();
	await page.getByRole('button', { name: 'Clear filters' }).click();
	await expect(page).toHaveURL(`${ORIGIN}/`);
	await expect(spines(page)).toHaveCount(OPENING_BOOKS);
});

test('the letter filter shelves by surname like a real library, and disables empty letters', async ({
	page
}) => {
	await page.goto('/');
	await page.getByRole('button', { name: /^Filters:/ }).click();
	await page.getByRole('menuitem', { name: /Author’s initial/ }).click();
	await expect(
		page.getByRole('menuitemradio', { name: 'Authors whose surname starts with X' })
	).toBeDisabled();
	await page.getByRole('menuitemradio', { name: 'Authors whose surname starts with C' }).click();

	await expect(page.getByRole('button', { name: 'Filters: Authors in C' })).toBeVisible();
	const authors = await spines(page).evaluateAll((els) =>
		els.map((el) => (el.getAttribute('aria-label') ?? '').split(', ')[1]?.split('. ')[0] ?? '')
	);
	expect(authors.length).toBeGreaterThan(0);
	for (const author of authors) expect(author.split(' ').at(-1)).toMatch(/^C/);
});

test('scrolling to the end of a long shelf brings the next books', async ({ page }) => {
	// Più stretto di un monitor largo: lì i primi 48 dorsi arrivano a meno di 600 px dalla fine e lo
	// scaffale, giustamente, carica i successivi prima ancora che si scorra.
	await page.setViewportSize({ width: 1024, height: 720 });
	await page.goto('/?letter=C');
	await expect(spines(page)).toHaveCount(PAGE_SIZE);
	await expect(page.getByText(/scroll the shelf to see them all/)).toBeVisible();

	await shelf(page)
		.locator('.scroller')
		.evaluate((el) => {
			el.scrollLeft = el.scrollWidth;
		});
	await expect(spines(page)).toHaveCount(PAGE_SIZE * 2);
});

test('an open book has nothing to fill in: it opens, and it closes', async ({ page }) => {
	await (await findBook(page, 'The Blue Notebook')).click();

	const dialog = bookDialog(page);
	await expect(dialog).toBeVisible();
	await expect(dialog.getByRole('heading', { name: /^The Blue Notebook,/ })).toBeAttached();
	await expect(dialog.getByRole('button', { name: 'Put the book back' })).toBeAttached();
	await expect(dialog.getByRole('textbox')).toHaveCount(0);
	await expect(dialog.getByRole('link')).toHaveCount(0);
});

test('Esc closes the book and puts focus back on its spine', async ({ page }) => {
	const book = await findBook(page, 'The Six O’Clock Tram');
	await book.click();
	await expect(bookDialog(page)).toBeVisible();

	await page.keyboard.press('Escape');

	await expect(bookDialog(page)).toBeHidden();
	await expect(book).toBeFocused();
	await expect(shelf(page).locator('.caption.visible'), 'nessuna etichetta sul libro rientrato').toHaveCount(
		0
	);
});

test('while a book is open, Tab never reaches the page behind it', async ({ page }) => {
	await (await findBook(page, 'The Low Houses')).click();
	await expect(bookDialog(page)).toBeVisible();

	for (let i = 0; i < 12; i++) {
		await page.keyboard.press('Tab');
		const focusEscapedToPage = await page.evaluate(
			() => document.activeElement !== document.body && document.activeElement?.closest('dialog') === null
		);
		expect(focusEscapedToPage, `Tab n. ${String(i + 1)}`).toBe(false);
	}
});

test('the 3D shelf takes over and draws the books once WebGL is ready', async ({ page }) => {
	await page.goto('/');
	await expect(page.locator('.books.in-3d')).toBeAttached({ timeout: 15_000 });
	const pixels = await page.locator('canvas.shelf-3d').screenshot();
	expect(new Set(pixels.subarray(0, 40_000)).size, 'il canvas non deve essere vuoto').toBeGreaterThan(64);
});

test.describe('the URL cannot be turned against the page', () => {
	test('markup in the search stays text and unknown filters are ignored', async ({ page }) => {
		let dialogs = 0;
		page.on('dialog', () => {
			dialogs++;
		});
		const attack = '<img src=x onerror=alert(1)>';
		await page.goto(`/?q=${encodeURIComponent(attack)}&letter=ZZ&year=../../etc&genre=<b>`);

		await expect(page.getByRole('searchbox')).toHaveValue(attack);
		await expect(page.getByRole('button', { name: 'Filters: none active' })).toBeVisible();
		await expect(page.locator('img[src="x"]')).toHaveCount(0);
		expect(dialogs).toBe(0);
	});

	test('the books endpoint clamps the offset and returns only matching books', async ({ request }) => {
		for (const offset of ['-5', 'abc', '999999999']) {
			const response = await request.get(`/libri?letter=C&da=${offset}`);
			expect(response.status()).toBe(200);
			const { books, total } = (await response.json()) as { books: { author: string }[]; total: number };
			expect(total).toBeGreaterThan(PAGE_SIZE);
			expect(books.length).toBeLessThanOrEqual(PAGE_SIZE);
			for (const { author } of books) expect(author.split(' ').at(-1)).toMatch(/^C/);
		}
		const empty = (await (await request.get('/libri')).json()) as { total: number };
		expect(empty.total).toBe(0);
	});
});

test('the 3D book lands in its place in the sheet', async ({ page }) => {
	const book = await findBook(page, 'The Six O’Clock Tram');
	await expect(page.locator('.books.in-3d')).toBeAttached({ timeout: 15_000 });
	await book.click();
	const dialog = bookDialog(page);
	await expect(dialog.locator('.slot.three-d')).toBeAttached();
	await page.waitForTimeout(2500);

	const slot = await dialog.locator('.slot').boundingBox();
	expect(slot).not.toBeNull();
	if (!slot) return;
	const where = { x: slot.x + 8, y: slot.y + 8, width: slot.width - 16, height: slot.height - 16 };
	const drawn = await page.screenshot({ clip: where });
	expect(
		new Set(drawn.subarray(0, 20_000)).size,
		'il libro deve essere disegnato nel suo posto'
	).toBeGreaterThan(64);
});

test('the shelf behaves like an app: no accidental selection or browser menu', async ({ page }) => {
	await page.goto('/');
	const first = spines(page).first();
	// Il blocco vale da quando la pagina è pronta: si riprova finché il menu del browser risulta bloccato.
	await expect
		.poll(() =>
			first.evaluate((el) => {
				const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
				el.dispatchEvent(event);
				return event.defaultPrevented;
			})
		)
		.toBe(true);
	await expect(first).toHaveCSS('user-select', 'none');
	await expect(page.getByRole('searchbox')).not.toHaveCSS('user-select', 'none');
});

test('the genre list is complete and scrolls by itself, never the whole menu', async ({ page }) => {
	await page.goto('/');
	const trigger = page.getByRole('button', { name: /^Filters:/ });
	await expect(async () => {
		if ((await trigger.getAttribute('aria-expanded')) !== 'true') await trigger.click();
		await expect(trigger).toHaveAttribute('aria-expanded', 'true', { timeout: 500 });
	}).toPass();
	const menu = page.getByRole('menu', { name: 'Filters' });
	const scrolls = (selector: string) =>
		page
			.locator(selector)
			.first()
			.evaluate((el) => el.scrollHeight - el.clientHeight);
	// Il primo livello sta tutto: nessuna barra, nessun vuoto.
	await expect(menu.getByRole('menuitem')).toHaveCount(3);
	await expect.poll(() => scrolls('.menu .pane')).toBeLessThanOrEqual(0);

	await menu.getByRole('menuitem', { name: /Genre/ }).click();
	await expect(page.getByRole('menuitemradio', { name: 'Travel' })).toHaveCount(1);
	const values = page.locator('.menu .pane').nth(1);
	await values.evaluate((el) => {
		el.scrollTop = el.scrollHeight;
	});
	await page.getByRole('button', { name: 'Genre', exact: true }).click();
	await expect(menu.getByRole('menuitem').first()).toBeInViewport();
	await expect(menu.getByRole('menuitem').last()).toBeInViewport();
	expect(await menu.evaluate((el) => el.scrollTop)).toBe(0);
});

test('the filter menu always reopens at its first level, without sliding back from a submenu', async ({
	page
}) => {
	await page.goto('/');
	const trigger = page.getByRole('button', { name: /^Filters:/ });
	await expect(async () => {
		if ((await trigger.getAttribute('aria-expanded')) !== 'true') await trigger.click();
		await expect(trigger).toHaveAttribute('aria-expanded', 'true', { timeout: 500 });
	}).toPass();
	await page.getByRole('menuitem', { name: /Year of publication/ }).click();
	await expect(page.locator('.track')).toHaveClass(/showing-options/);

	await trigger.click();
	await expect(trigger).toHaveAttribute('aria-expanded', 'false');
	await trigger.click();
	await expect(trigger).toHaveAttribute('aria-expanded', 'true');
	const track = page.locator('.track');
	await expect(track).not.toHaveClass(/showing-options/);
	expect(await track.evaluate((el) => el.getAnimations().length)).toBe(0);
});

async function closeOverNeighbour(
	page: Page
): Promise<{ neighbour: Locator; box: { x: number; y: number; width: number; height: number } }> {
	await page.goto('/');
	const books = spines(page);
	const neighbour = books.nth(3);
	await expect(neighbour).toBeVisible();
	const box = await neighbour.boundingBox();
	if (!box) throw new Error('il vicino deve avere una posizione');
	await books.nth(2).click();
	await expect(bookDialog(page)).toBeVisible();
	// Come una persona: si chiude solo dopo che il libro è atterrato nella scheda (i tempi sono della fisica).
	await page.waitForTimeout(3500);
	await settled(page);
	// Si chiude con un clic fuori dalla scheda, proprio sopra il libro accanto: il puntatore resta lì.
	await page.mouse.click(box.x + box.width / 2, box.y + box.height - 20);
	await expect(bookDialog(page)).toBeHidden({ timeout: 10_000 });
	return { neighbour, box };
}

test('after the book lands, the neighbour under the pointer does not jump towards the viewer', async ({
	page
}, testInfo) => {
	test.skip(testInfo.project.name === 'mobile', 'sul telefono il puntatore non resta sul vicino');
	const { neighbour } = await closeOverNeighbour(page);
	await expect(neighbour, "il vicino non scatta all'atterraggio").toHaveAttribute('data-returning', '');
	await expect(shelf(page).locator('.caption.visible')).toHaveCount(0);
});

test('as soon as the pointer moves, the shelf answers to it again', async ({ page }, testInfo) => {
	test.skip(testInfo.project.name === 'mobile', 'sul telefono non esiste il passaggio del puntatore');
	const { neighbour } = await closeOverNeighbour(page);
	// Misurato dopo la chiusura: il focus restituito al libro rientrato può spostare lo scaffale di poco.
	const box = await neighbour.boundingBox();
	if (!box) throw new Error('il vicino deve avere una posizione');
	// Come una mano vera: il mouse si muove avanti e indietro finché lo scaffale, appena tornato, risponde.
	let wiggle = 0;
	await expect(async () => {
		wiggle = wiggle === 0 ? 8 : 0;
		await page.mouse.move(box.x + box.width / 2 + wiggle, box.y + box.height - 40, { steps: 4 });
		await expect(neighbour).not.toHaveAttribute('data-returning', { timeout: 500 });
	}).toPass({ timeout: 10_000 });
	await expect(shelf(page).locator('.caption.visible')).toHaveCount(1);
});
