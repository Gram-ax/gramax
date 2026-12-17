import { PRINT_PREVIEW } from "@utils/budgets";
import { dropFocus, inTallWindow } from "@utils/snapshot";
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
const printPreview = (sharedPage: Page) => sharedPage.getByRole("region", { name: "Print preview" });
const closePreviewButton = (sharedPage: Page) =>
	printPreview(sharedPage).getByRole("button", { name: "Close", exact: true });
const printedPages = (sharedPage: Page) => printPreview(sharedPage).getByRole("group", { name: "Page", exact: true });

editorTest.afterEach(async ({ sharedPage }) => {
	const close = closePreviewButton(sharedPage);
	if (await close.count()) await close.click();
	await expect(printPreview(sharedPage)).toHaveCount(0);
});

const exportCatalogToPdf = async (sharedPage: Page) => {
	await sharedPage.getByRole("button", { name: "Share", exact: true }).click();
	const exportPopover = sharedPage.getByRole("dialog");
	await exportPopover.getByRole("radio", { name: "Export", exact: true }).click();
	await exportPopover.getByRole("tab", { name: "Catalog", exact: true }).click();
	await exportPopover.getByRole("radio", { name: "PDF", exact: true }).click();
	await sharedPage.getByRole("button", { name: /^Download PDF$/ }).click();
	await expect(printPreview(sharedPage)).toBeVisible({ timeout: PRINT_PREVIEW });
};

// A printed page box is 1350px tall; the window has to show all of it for a shot of the page.
const PAGE_WINDOW = 1700;

/** The first printed page a card of this kind lands on. */
const pageWithCard = (sharedPage: Page, card = ".op-card") =>
	printedPages(sharedPage)
		// biome-ignore lint/plugin: operation cards of @gramax/openapi-viewer carry no role or name
		.filter({ has: sharedPage.locator(card) })
		.first();

// Everything above is satisfied by an element that owns a box and is not `visibility: hidden`, and says
// nothing about an ancestor clipping it away. That is exactly how this broke once: the preview sat in the flow
// as a flex item of an article column with no height left over, so its own overflow cut all 1350px of every
// page out of sight -- the screen showed nothing while every locator here still reported "visible". A second
// thing did the same from the front: the export dialog's overlay stayed behind, covering the preview, because
// only the print stylesheet takes it away. Hit-testing separates the two readings: whatever paints at a point
// has to be the preview itself.
const probePainted = (sharedPage: Page) =>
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

editorTest.describe("OpenApi in the PDF export", () => {
	// One export, read every way the print can go wrong. Each step checks softly, so the report names every
	// broken one of the same print; dismissing the preview comes last, since it takes the pages away.
	editorTest("prints an OpenAPI block inserted from the toolbar", async ({ editor, sharedPage }) => {
		await editor.clickToolbar("semiBlocks");
		await sharedPage.getByRole("menuitemradio", { name: "OpenAPI" }).click();
		await expect(sharedPage.getByTestId("open-api")).toBeVisible();

		await exportCatalogToPdf(sharedPage);

		await editorTest.step("pages end up on screen, not merely in the document", async () => {
			await expect.soft(printedPages(sharedPage).first()).toBeVisible();
			// Ретраем весь замер, а не ждём общей тишины: оверлей диалога экспорта уходит только со
			// стилем печати, и одноразовое hit-тестирование ловит кадр, где он ещё сверху. Ждём
			// наблюдаемую картинку — она и есть предмет проверки.
			await expect
				.configure({ soft: true })
				.poll(() => probePainted(sharedPage), { timeout: PRINT_PREVIEW })
				.toEqual({ page: "preview", closeButton: "preview" });
		});

		await editorTest.step("every operation prints open", async () => {
			// The export's copy is drawn with `layout="print"`: paper cannot be unfolded, so every operation goes
			// to it open. The count of bodies is asserted first on purpose: this pair of locators named the
			// viewer's old custom elements for a while, matched nothing, and the emptiness alone made the check
			// below pass.
			// biome-ignore lint/plugin: operation cards of @gramax/openapi-viewer carry no role or name
			await expect.soft(sharedPage.locator(".print-body .op-card").first()).toBeVisible();
			// biome-ignore lint/plugin: operation bodies of @gramax/openapi-viewer carry no role or name
			expect.soft(await sharedPage.locator(".print-body .op-body").count()).toBeGreaterThan(0);
			// biome-ignore lint/plugin: operation bodies of @gramax/openapi-viewer carry no role or name
			const hiddenBodies = await sharedPage
				.locator(".print-body .op-body")
				.evaluateAll((nodes) => nodes.filter((node) => getComputedStyle(node).display === "none").length);
			expect.soft(hiddenBodies).toBe(0);

			// The search field is the screen's: the print layout leaves it out of the markup altogether.
			// biome-ignore lint/plugin: the search field of @gramax/openapi-viewer has no accessible name
			await expect.soft(sharedPage.locator(".print-body .search-field")).toHaveCount(0);
		});

		await editorTest.step("cards carry no shadow the page edge could slice", async () => {
			// A card sits flush against its page, and the page clips (`overflow: hidden`). A shadow there cannot
			// fade out: it is cut into a hard line down the side of the card and squares off the corner it
			// crosses -- the "second, misaligned border" a reader reports. The page, not the card: a shadow falls
			// outside the card's own box, where a shot of the card alone never looks.
			await dropFocus(sharedPage);
			await inTallWindow(sharedPage, PAGE_WINDOW, () =>
				expect.soft(pageWithCard(sharedPage)).toHaveScreenshot("op-card-page.png"),
			);
		});

		await editorTest.step("card outlines survive the print stylesheet", async () => {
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
				await dropFocus(sharedPage);
				for (const card of ["op-card", "model-card"]) {
					const page = pageWithCard(sharedPage, `.${card}`);
					await expect.soft(page).toBeVisible();
					await inTallWindow(sharedPage, PAGE_WINDOW, () =>
						expect.soft(page).toHaveScreenshot(`${card}-page-print.png`),
					);
				}
			} finally {
				// Media emulation outlives the test -- the page is shared by the whole worker.
				await sharedPage.emulateMedia({ media: null });
			}
		});

		await editorTest.step("the debug preview can be dismissed", async () => {
			await closePreviewButton(sharedPage).click();

			await expect.soft(printPreview(sharedPage)).toHaveCount(0);
			await expect.soft(sharedPage.getByTestId("open-api")).toBeVisible();
		});
	});
});
