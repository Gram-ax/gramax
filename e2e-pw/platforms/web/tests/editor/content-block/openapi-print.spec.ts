import { PRINT_PREVIEW } from "@utils/budgets";
import { editorTest } from "@web/fixtures/editor.fixture";
import { expect, type Page } from "playwright/test";

/**
 * What an OpenAPI block looks like on paper.
 *
 * The PDF export paginates its own copy of the article: it measures every top-level node and lifts it into
 * fixed-height page boxes that clip. An OpenAPI block is far taller than a page, so it is the one block that
 * gets dealt out across pages, and everything asserted below is about surviving that.
 *
 * Runnable at all only because `NO_PRINT` (set for every run in base.fixture) stops the export just before
 * `window.print()`: the browser's dialog is modal and would hang the worker, while the paginated pages stay
 * in the document for these assertions.
 */

// The preview is a bottom view that outlives the test unless dismissed -- nothing reloads the page between
// scenarios in a worker. Left standing, the next test's `setMarkdown` runs against a document the export is
// still rewriting, and dies with "execution context was destroyed" long before its own assertions.
editorTest.afterEach(async ({ sharedPage }) => {
	const close = sharedPage.locator(".print-debug-close");
	if (await close.count()) await close.click();
	await expect(sharedPage.locator(".print-body")).toHaveCount(0);
});

const exportCatalogToPdf = async (sharedPage: Page) => {
	await sharedPage.getByTestId("catalog-actions").click();
	await sharedPage.getByRole("menuitem", { name: /Export/i }).click();
	await sharedPage.getByRole("menuitem", { name: /Catalog to PDF/i }).click();
	await sharedPage.getByRole("button", { name: /Open print dialog/i }).click();
	await expect(sharedPage.locator(".print-debug-preview")).toBeVisible({ timeout: PRINT_PREVIEW });
};

editorTest.describe("OpenApi in the PDF export", () => {
	editorTest("pages end up on screen, not merely in the document", async ({ editor, sharedPage }) => {
		await editor.clickToolbar("semiBlocks");
		await sharedPage.getByRole("menuitemradio", { name: "OpenAPI" }).click();
		await expect(sharedPage.locator('[data-testid="open-api"]')).toBeVisible();

		await exportCatalogToPdf(sharedPage);

		await expect(sharedPage.locator(".print-body .page").first()).toBeVisible();

		// Everything above is satisfied by an element that owns a box and is not `visibility: hidden`, and
		// says nothing about an ancestor clipping it away. That is exactly how this broke once: the preview
		// sat in the flow as a flex item of an article column with no height left over, so its own overflow
		// cut all 1350px of every page out of sight -- the screen showed nothing while every locator here
		// still reported "visible". A second thing did the same from the front: the export dialog's overlay
		// stayed behind, covering the preview, because only the print stylesheet takes it away.
		// Hit-testing separates the two readings: whatever paints at a point has to be the preview itself.
		// Ретраем весь замер, а не ждём общей тишины: оверлей диалога экспорта уходит только со
		// стилем печати, и одноразовое hit-тестирование ловит кадр, где он ещё сверху. Ждём
		// наблюдаемую картинку — она и есть предмет проверки.
		const probePainted = () =>
			sharedPage.evaluate(() => {
				const probe = (el: Element | null, dx: number, dy: number) => {
					if (!el) return "missing";
					const rect = el.getBoundingClientRect();
					const hit = document.elementFromPoint(
						Math.min(Math.max(rect.x + dx, 1), window.innerWidth - 1),
						Math.min(Math.max(rect.y + dy, 1), window.innerHeight - 1),
					);
					if (!hit) return "nothing";
					return hit.closest(".print-debug-preview") ? "preview" : `covered by ${hit.tagName.toLowerCase()}`;
				};

				return {
					page: probe(document.querySelector(".print-body .page"), 40, 40),
					closeButton: probe(document.querySelector(".print-debug-close"), 16, 16),
				};
			});

		await expect
			.poll(probePainted, { timeout: PRINT_PREVIEW })
			.toEqual({ page: "preview", closeButton: "preview" });
	});

	editorTest("every operation prints open", async ({ editor, sharedPage }) => {
		await editor.clickToolbar("semiBlocks");
		await sharedPage.getByRole("menuitemradio", { name: "OpenAPI" }).click();
		await expect(sharedPage.locator('[data-testid="open-api"]')).toBeVisible();

		await exportCatalogToPdf(sharedPage);

		// The export's copy is drawn with `layout="print"`: paper cannot be unfolded, so every operation goes to
		// it open. The count of bodies is asserted first on purpose: this pair of locators named the viewer's old
		// custom elements for a while, matched nothing, and the emptiness alone made the check below pass.
		await expect(sharedPage.locator(".print-body .op-card").first()).toBeVisible();
		const bodies = await sharedPage.locator(".print-body .op-body").count();
		expect(bodies).toBeGreaterThan(0);
		const hiddenBodies = await sharedPage
			.locator(".print-body .op-body")
			.evaluateAll((nodes) => nodes.filter((node) => getComputedStyle(node).display === "none").length);
		expect(hiddenBodies).toBe(0);

		// The search field is the screen's: the print layout leaves it out of the markup altogether.
		await expect(sharedPage.locator(".print-body .search-field")).toHaveCount(0);
	});

	editorTest("cards carry no shadow the page edge could slice", async ({ editor, sharedPage }) => {
		await editor.clickToolbar("semiBlocks");
		await sharedPage.getByRole("menuitemradio", { name: "OpenAPI" }).click();
		await expect(sharedPage.locator('[data-testid="open-api"]')).toBeVisible();

		await exportCatalogToPdf(sharedPage);

		// A card sits flush against its page, and the page clips (`overflow: hidden`). A shadow there cannot
		// fade out: it is cut into a hard line down the side of the card and squares off the corner it crosses
		// -- the "second, misaligned border" a reader reports. On screen the same cards keep their shadow.
		const [inPrint, printedCards] = await Promise.all([
			sharedPage
				.locator(".print-body .op-card")
				.evaluateAll((cards) => cards.filter((card) => getComputedStyle(card).boxShadow !== "none").length),
			sharedPage.locator(".print-body .op-card").count(),
		]);

		// Считаем карточки на бумаге, а не тени на экране: карточку рисует кит, и рисует он её рамкой, без
		// тени в обеих темах. Прежняя проверка требовала тень на экране — это правда старого вьюера, а не
		// правило печати. Без счётчика «теней ноль» стало бы истиной и на пустом экспорте.
		expect(printedCards).toBeGreaterThan(0);
		expect(inPrint).toBe(0);
	});

	editorTest("card outlines survive the print stylesheet", async ({ editor, sharedPage }) => {
		await editor.clickToolbar("semiBlocks");
		await sharedPage.getByRole("menuitemradio", { name: "OpenAPI" }).click();
		await expect(sharedPage.locator('[data-testid="open-api"]')).toBeVisible();

		await exportCatalogToPdf(sharedPage);

		try {
			// Everything else here runs under screen media, where the export merely reproduces the print DOM.
			// This one needs the print stylesheet itself, because that is what breaks the outline.
			await sharedPage.emulateMedia({ media: "print" });

			// A card rounds its corners by clipping: the head inside it is a square box carrying its own
			// background, painted straight across the rounded border. Printing blankets the layout with
			// `* { overflow: visible }`, which suits scroll containers and strips exactly the clip the corners
			// depend on -- so on paper each corner came out as a break in the outline.
			// Every bordered card in the package, not only the operation one: they are built identically, so
			// a fix that named just one would leave the schemas printing wrong.
			const clipping = await sharedPage
				.locator(".print-body :is(.op-card, .model-card, .diagnostics-group)")
				.evaluateAll((cards) =>
					cards.map(
						(card) => `${card.className.toString().split(" ")[0]}:${getComputedStyle(card).overflow}`,
					),
				);

			expect(clipping.length).toBeGreaterThan(0);
			expect(clipping.filter((value) => !value.includes(":hidden"))).toEqual([]);
		} finally {
			// Media emulation outlives the test -- the page is shared by the whole worker.
			await sharedPage.emulateMedia({ media: null });
		}
	});

	editorTest("the debug preview can be dismissed", async ({ editor, sharedPage }) => {
		await editor.clickToolbar("semiBlocks");
		await sharedPage.getByRole("menuitemradio", { name: "OpenAPI" }).click();
		await expect(sharedPage.locator('[data-testid="open-api"]')).toBeVisible();

		await exportCatalogToPdf(sharedPage);

		await sharedPage.locator(".print-debug-close").click();

		await expect(sharedPage.locator(".print-body")).toHaveCount(0);
		await expect(sharedPage.locator('[data-testid="open-api"]')).toBeVisible();
	});
});
