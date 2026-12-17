import { expect } from "@playwright/test";
import { catalogTest } from "@web/fixtures/catalog.fixture";

// Catalog settings: the plain props on the "General" and "Repository" tabs.
// Custom catalog *properties* (flags/enums) are a different feature — see ../properties/catalog-manage.spec.ts.

catalogTest.use({
	startUrl: "/test-catalog",
	dir: new URL(".", import.meta.url),
	isolated: true,
});

catalogTest.describe("Catalog properties", () => {
	catalogTest("title and description are saved", async ({ catalogPage }) => {
		await catalogPage.openCatalogSettings();
		await catalogPage.modal.getByRole("textbox", { name: "Catalog Title" }).fill("Тест");
		await catalogPage.modal.getByRole("textbox", { name: "Description" }).fill("123");
		await catalogPage.saveSettings();

		const props = await catalogPage.catalog("test-catalog").props();
		expect(props).toMatchObject({ title: "Тест", description: "123" });
	});

	catalogTest("a tab that does not fit fades out at the bottom until its end is reached", async ({ catalogPage }) => {
		await catalogPage.openCatalogSettings();
		const scroller = await catalogPage.modal
			.getByRole("textbox", { name: "Catalog Title" })
			.evaluateHandle((el) => {
				let node = el.parentElement;
				while (getComputedStyle(node).overflowY !== "auto") node = node.parentElement;
				return node;
			});
		const fadesAtBottom = () =>
			scroller.evaluate((el) => /(transparent|rgba\(0, 0, 0, 0\))\)$/.test(getComputedStyle(el).maskImage));

		await expect.poll(fadesAtBottom).toBe(true);
		await scroller.evaluate((el) => el.scrollTo({ top: el.scrollHeight }));
		await expect.poll(fadesAtBottom).toBe(false);
	});

	catalogTest("fields on the glass have a translucent border and fill", async ({ catalogPage }) => {
		await catalogPage.openCatalogSettings();
		const { border, fill } = await catalogPage.modal
			.getByRole("textbox", { name: "Catalog Title" })
			.evaluate((el) => {
				const style = getComputedStyle(el.parentElement);
				return { border: style.borderTopColor, fill: style.backgroundColor };
			});

		expect(border).toMatch(/, 0\.12\)$/);
		expect(fill).toMatch(/, 0\.7\)$/);
	});

	catalogTest("the backdrop dims by a quarter and fades in over 200 ms", async ({ catalogPage, sharedPage }) => {
		await catalogPage.openCatalogSettings();
		const backdrop = await sharedPage.evaluate(() => {
			const overlay = document.querySelector<HTMLElement>("[data-state=open].fixed.inset-0");
			return {
				color: getComputedStyle(overlay).backgroundColor,
				duration: getComputedStyle(overlay).animationDuration,
			};
		});

		expect(backdrop.color).toMatch(/\/ 0\.25\)$|, 0\.25\)$/);
		expect(backdrop.duration).toBe("0.2s");
	});

	catalogTest("the error check opens in the same window as the settings", async ({ catalogPage, sharedPage }) => {
		const size = (dialog: typeof catalogPage.modal) => dialog.evaluate((el) => [el.offsetWidth, el.offsetHeight]);

		await catalogPage.openCatalogSettings();
		const settingsSize = await size(catalogPage.modal);
		await sharedPage.keyboard.press("Escape");
		await expect(catalogPage.modal).toBeHidden();

		// A menu opened right after a dialog closes loses to the focus the dialog hands back to its trigger.
		await expect(async () => {
			await sharedPage.getByTestId("catalog-actions").click();
			await sharedPage.getByRole("menuitem", { name: "Check for errors" }).click({ timeout: 2000 });
			await expect(sharedPage.getByRole("dialog")).toBeVisible({ timeout: 1000 });
		}).toPass();
		expect(await size(sharedPage.getByRole("dialog"))).toEqual(settingsSize);
	});

	catalogTest("the window moves by its title and opens as it was left", async ({ catalogPage, sharedPage }) => {
		const dragBy = async (from: { x: number; y: number }, dx: number, dy: number) => {
			await sharedPage.mouse.move(from.x, from.y);
			await sharedPage.mouse.down();
			await sharedPage.mouse.move(from.x + dx, from.y + dy, { steps: 5 });
			await sharedPage.mouse.up();
		};

		const settledBox = async () => {
			const layoutWidth = await catalogPage.modal.evaluate((el) => el.offsetWidth);
			await expect.poll(async () => (await catalogPage.modal.boundingBox()).width).toBe(layoutWidth);
			return catalogPage.modal.boundingBox();
		};

		await catalogPage.openCatalogSettings();
		const start = await settledBox();

		await dragBy({ x: start.x + start.width, y: start.y + start.height / 2 }, -120, 0);
		await expect
			.poll(() => catalogPage.modal.boundingBox())
			.toMatchObject({ x: start.x, width: start.width - 120 });

		const title = await catalogPage.modal.getByText("Catalog Settings", { exact: true }).boundingBox();
		await dragBy({ x: title.x + 5, y: title.y + 5 }, -40, 15);
		await expect
			.poll(() => catalogPage.modal.boundingBox())
			.toMatchObject({ x: start.x - 40, y: start.y + 15, width: start.width - 120 });

		await sharedPage.reload();
		await catalogPage.openCatalogSettings();
		await expect
			.poll(() => catalogPage.modal.boundingBox())
			.toMatchObject({ x: start.x - 40, y: start.y + 15, width: start.width - 120 });
	});

	catalogTest("the window follows the cursor without lagging behind", async ({ catalogPage, sharedPage }) => {
		const nextFrames = () =>
			sharedPage.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));

		await catalogPage.openCatalogSettings();
		const layoutWidth = await catalogPage.modal.evaluate((el) => el.offsetWidth);
		await expect.poll(async () => (await catalogPage.modal.boundingBox()).width).toBe(layoutWidth);
		const start = await catalogPage.modal.boundingBox();
		const title = await catalogPage.modal.getByText("Catalog Settings", { exact: true }).boundingBox();

		await sharedPage.mouse.move(title.x + 5, title.y + 5);
		await sharedPage.mouse.down();
		await sharedPage.mouse.move(title.x + 105, title.y + 5);
		await nextFrames();
		expect((await catalogPage.modal.boundingBox()).x).toBe(start.x + 100);
		await sharedPage.mouse.up();
	});

	catalogTest.describe("saving with an invalid field on another tab opens that field", () => {
		const cases = [
			{ field: "Catalog Title", tab: "General", from: "Repository", value: "" },
			{ field: "Name", tab: "Repository", from: "General", value: "a" },
			{ field: "Description", tab: "General", from: "Repository", value: "x".repeat(51) },
		];

		for (const { field, tab, from, value } of cases) {
			catalogTest(`${field} on ${tab}`, async ({ catalogPage }) => {
				const input = catalogPage.modal.getByRole("textbox", { name: field, exact: true });

				await catalogPage.openCatalogSettings(tab);
				await input.fill(value);
				await catalogPage.modal.getByRole("button", { name: from, exact: true }).click();
				await expect(input).toBeHidden();
				await catalogPage.modal.getByRole("button", { name: "Save" }).click();

				await expect(input).toBeFocused();
				await expect(input).toHaveAttribute("aria-invalid", "true");
			});
		}
	});

	catalogTest("repository url renames the catalog and docroot is saved", async ({ catalogPage, sharedPage }) => {
		const url = () => catalogPage.modal.getByRole("textbox", { name: "Name", exact: true });
		const docroot = () => catalogPage.modal.getByRole("textbox", { name: "Subdirectory" });

		await catalogPage.openCatalogSettings("Repository");
		await url().fill("renamed-catalog");
		await docroot().fill("docs/inner");
		await catalogPage.saveSettings();

		// The url is the catalog's system name, so saving it moves the reader to the new address.
		await expect(sharedPage).toHaveURL(/\/renamed-catalog(\/|$)/);

		// The docroot is not a stored prop — it is where the catalog's root category sits on disk.
		expect(await catalogPage.catalog("renamed-catalog").rootCategoryPath()).toBe("renamed-catalog/docs/inner");

		// The move keeps the logical paths, so every article is still reachable at its old address.
		await catalogPage.goto("/renamed-catalog/parent-category/child-category/leaf-article");
		expect((await catalogPage.currentArticleProps()).title).toBe("Leaf Article");
		expect((await catalogPage.currentArticleContent()).md).toContain("Leaf article content.");

		// Both values come back from the form once the catalog has been re-read.
		await sharedPage.reload();
		await catalogPage.openCatalogSettings("Repository");
		await expect(url()).toHaveValue("renamed-catalog");
		await expect(docroot()).toHaveValue("docs/inner");
	});
});
