import { catalogTest } from "@web/fixtures/catalog.fixture";
import { expect, type Page } from "playwright/test";

/**
 * An OpenAPI block on paper once the print layout is the package's own contract.
 *
 * The export renders its own copy of the article and hands the viewer `layout="print"` before anything is
 * measured: every operation is drawn open — paper cannot be unfolded, and a reference printed as a list of
 * endpoint names has nothing to read in it — while the screen's own things stay off it: the search field,
 * the request mode and the Try it panel, and with the panel the token the reader typed into Authorize.
 *
 * Until this contract existed the token stayed off paper only because a Gramax stylesheet took the operation
 * bodies out of the flow by their class names. A renamed class in the package would have put it back.
 *
 * `NO_PRINT` (set for every run in base.fixture) stops the export just before `window.print()`, leaving the
 * paginated pages in the document to be measured; the close button it renders is the one signal that
 * pagination is over.
 */
catalogTest.use({
	startUrl: "/print-expanded/api",
	dir: new URL(".", import.meta.url),
	isolated: true,
});

catalogTest.setTimeout(240_000);

const TOKEN = "e2e-print-token";

const printPreview = (page: Page) => page.getByRole("region", { name: "Print preview" });
const closePreviewButton = (page: Page) => printPreview(page).getByRole("button", { name: "Close", exact: true });

const authorize = async (page: Page) => {
	const block = page.getByTestId("open-api");
	await expect(block).toBeVisible();
	// The header opens the dialog for every scheme; each operation carries its own lock button with the same name.
	// biome-ignore lint/plugin: the block header of @gramax/openapi-viewer has no role; operations carry their own Authorize buttons
	await block.locator("header").getByRole("button", { name: "Authorize", exact: true }).click();
	// Page-wide: the dialog is a modal the viewer draws through the host's portal, outside the article — inside
	// the editor's contenteditable the kit's `aria-hidden` on the article's own paragraphs made ProseMirror
	// re-read the document, and the node view died with the dialog in it.
	// biome-ignore lint/plugin: the auth dialog of @gramax/openapi-viewer has no dialog role
	const dialog = page.locator(".auth-dialog");
	await expect(dialog).toBeVisible();
	// biome-ignore lint/plugin: the token field of @gramax/openapi-viewer has no label
	await dialog.locator('[data-auth-scheme="bearerAuth"][data-auth-field="token"]').fill(TOKEN);
	await dialog.getByRole("button", { name: "Save" }).click();
	await expect(dialog).toHaveCount(0);
};

const exportCatalogToPdf = async (page: Page) => {
	const open = async (name: RegExp, role: "menuitem" | "button" = "menuitem") => {
		const target = page.getByRole(role, { name });
		await expect(target).toBeVisible({ timeout: 30_000 });
		await target.click();
	};
	await page.getByRole("button", { name: "Share", exact: true }).click();
	const exportPopover = page.getByRole("dialog");
	await exportPopover.getByRole("radio", { name: "Export", exact: true }).click();
	await exportPopover.getByRole("tab", { name: "Catalog", exact: true }).click();
	await exportPopover.getByRole("radio", { name: "PDF", exact: true }).click();
	await open(/^Download PDF$/, "button");
	// `.print-body` appears on the first frame of pagination; the close button is rendered from `handleDone`
	// (PrintView.tsx), only once every page has been dealt out.
	await expect(closePreviewButton(page)).toBeVisible({ timeout: 180_000 });
};

const operationCards = (page: Page) =>
	printPreview(page).evaluate((preview: HTMLElement) => {
		const body = preview.querySelector(".print-body") as HTMLElement;
		return [...body.querySelectorAll<HTMLElement>(".op-card")].map((card) => {
			const content = card.querySelector<HTMLElement>(".op-body");
			return {
				// The head opens a card once; a continuation the paginator makes of it carries the body on alone.
				head: !!card.querySelector(".op-head"),
				bodyShown: !!content && getComputedStyle(content).display !== "none" && content.offsetHeight > 0,
			};
		});
	});

const screenThingsOnPaper = (page: Page) =>
	printPreview(page).evaluate((preview: HTMLElement, token: string) => {
		const body = preview.querySelector(".print-body") as HTMLElement;
		const docs = [...body.querySelectorAll<HTMLElement>("openapi-doc")];
		const count = (selector: string) => docs.reduce((n, doc) => n + doc.querySelectorAll(selector).length, 0);
		return {
			docs: docs.length,
			tokenOnPaper: docs.some((doc) => (doc.textContent ?? "").includes(token)),
			tryControls: count(".try-result, [data-curl], input, textarea, .auth-dialog"),
			searchFields: count(".search-field"),
		};
	}, TOKEN);

// Nothing on paper can be pressed, typed into or switched: what the screen offers to choose between is printed
// in full. Counted by role and under print media, not by the package's class names — a control renamed or added
// in the package is still a control.
const controlsOnPaper = async (page: Page) => {
	await page.emulateMedia({ media: "print" });
	const controls = await printPreview(page).evaluate((preview: HTMLElement) => {
		const body = preview.querySelector(".print-body") as HTMLElement;
		return [
			...body.querySelectorAll<HTMLElement>(
				"openapi-doc :is(button, [role='tab'], [role='combobox'], input, select, textarea)",
			),
		]
			.filter((node) => node.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }))
			.filter((node) => node.getBoundingClientRect().width > 0)
			.map(
				(node) =>
					`${node.tagName.toLowerCase()}.${String(node.className).slice(0, 40)} «${(node.textContent ?? "").trim().slice(0, 30)}»`,
			);
	});
	await page.emulateMedia({ media: null });
	return controls;
};

const pagination = (page: Page) =>
	printPreview(page).evaluate((preview: HTMLElement) => {
		const body = preview.querySelector(".print-body") as HTMLElement;
		const boxes = [...body.querySelectorAll<HTMLElement>(".page")];
		// Measured on `.page-content`: `.page` is a flex column whose content child clips first, so the outer box
		// never reports the overflow.
		const clipBoxes = boxes.map((box) => box.querySelector<HTMLElement>(".page-content") ?? box);
		const text = body.textContent ?? "";
		return {
			pages: boxes.length,
			// Named, not counted: a page that clips is a page whose last element was booked short, and which one it
			// is and by how much is the whole of the diagnosis. `0` says only that something is wrong.
			clipped: clipBoxes
				.map((box, index) => ({ index, over: box.scrollHeight - box.clientHeight, box }))
				.filter((page) => page.over > 1)
				.map((page) => ({
					index: page.index,
					over: page.over,
					tail: [...page.box.querySelectorAll<HTMLElement>(".op-card, .markdown > *, p")]
						.slice(-3)
						.map((node) => ({
							cls: String(node.className || node.tagName).slice(0, 24),
							height: Math.round(node.getBoundingClientRect().height),
							text: (node.textContent || "").trim().slice(0, 24),
						})),
				})),
			summaries: ["List pets", "Add a pet", "Rename a pet", "Remove a pet", "Import pets"].filter((summary) =>
				text.includes(summary),
			),
			// The tall description's last paragraph is what a clipped card would lose first.
			tailOnPaper: text.includes("Абзац 40."),
			// The last line of the last response of an operation whose request and responses are taller than a page:
			// placed whole, that part went to the next sheet and was cut by its edge.
			importTailOnPaper: text.includes("ХВОСТ-ИМПОРТА"),
		};
	});

const printedBodies = (page: Page) =>
	printPreview(page).evaluate((preview: HTMLElement) => {
		const body = preview.querySelector(".print-body") as HTMLElement;
		const texts = (selector: string) =>
			[...body.querySelectorAll(selector)].map((node) => (node.textContent ?? "").trim());
		const pages = [...body.querySelectorAll(":scope > .page")];
		const pageOf = (needle: string) => pages.findIndex((page) => (page.textContent ?? "").includes(needle));
		return {
			captions: [...new Set(texts(".print-caption"))],
			auth: [...new Set(texts(".op-auth"))],
			variables: texts(".server-variables-table th").slice(0, 4),
			servers: [...new Set(texts(".server-print-url"))],
			// A sixty-item example is several pages of code: its first and last item land on different sheets.
			firstItemPage: pageOf("pet-01"),
			lastItemPage: pageOf("pet-60"),
		};
	});

catalogTest.describe("An OpenAPI block with a reader's token in the PDF export", () => {
	catalogTest.afterEach(async ({ sharedPage }) => {
		const close = closePreviewButton(sharedPage);
		if (await close.count()) await close.click();
		await expect(printPreview(sharedPage)).toHaveCount(0, { timeout: 30_000 });
	});

	// One export, read every way the print can go wrong. Each step checks softly, so the report names every
	// broken one of the same print.
	catalogTest("prints the block after the reader authorized", async ({ sharedPage, basePage }) => {
		await basePage.waitForLoad();
		await authorize(sharedPage);
		await exportCatalogToPdf(sharedPage);

		await catalogTest.step("Prints every operation open", async () => {
			const cards = await operationCards(sharedPage);
			// Five operations; two of them are taller than a page and are dealt out over several boxes, so there
			// are more cards on paper than operations — a continuation carries the body on without the head.
			expect.soft(cards.filter((card) => card.head)).toHaveLength(5);
			expect.soft(cards.length).toBeGreaterThan(5);
			expect.soft(cards.filter((card) => !card.bodyShown)).toEqual([]);
		});

		await catalogTest.step("Leaves the token and every control off the paper", async () => {
			const paper = await screenThingsOnPaper(sharedPage);
			expect.soft(paper.docs).toBeGreaterThan(0);
			expect.soft(paper.tokenOnPaper).toBe(false);
			expect.soft(paper.tryControls).toBe(0);
			expect.soft(paper.searchFields).toBe(0);

			expect.soft(await controlsOnPaper(sharedPage)).toEqual([]);

			// The reader's own copy keeps what was typed: the export never touched it.
			// biome-ignore lint/plugin: the auth dialog of @gramax/openapi-viewer has no dialog role
			await expect.soft(sharedPage.locator(".auth-dialog")).toHaveCount(0);
		});

		await catalogTest.step("Loses no operation and clips no page", async () => {
			const pages = await pagination(sharedPage);
			expect.soft(pages.pages).toBeGreaterThan(0);
			expect.soft(pages.clipped).toEqual([]);
			expect
				.soft(pages.summaries)
				.toEqual(["List pets", "Add a pet", "Rename a pet", "Remove a pet", "Import pets"]);
			expect.soft(pages.tailOnPaper).toBe(true);
			expect.soft(pages.importTailOnPaper).toBe(true);
		});

		await catalogTest.step("Prints every body in full, under the words the screen's switches said", async () => {
			const paper = await printedBodies(sharedPage);
			expect
				.soft(paper.captions)
				.toEqual(
					expect.arrayContaining([
						"Schema",
						"Example: Первая партия",
						"Example: Пустая партия",
						"Example",
						"Code sample: curl",
						"Code sample: fetch",
					]),
				);
			expect.soft(paper.auth).toEqual(["Authorization: Bearer token"]);
			expect.soft(paper.variables).toEqual(["Variable", "Default", "Allowed values", "Description"]);
			// As the spec declares them, variables at their defaults: the page the export runs on is not the API's.
			expect.soft(paper.servers).toEqual(["/mock-api/v1", "https://eu.pets.example.test/v1"]);
			expect.soft(paper.firstItemPage).toBeGreaterThanOrEqual(0);
			expect.soft(paper.lastItemPage).toBeGreaterThan(paper.firstItemPage);
		});
	});
});
