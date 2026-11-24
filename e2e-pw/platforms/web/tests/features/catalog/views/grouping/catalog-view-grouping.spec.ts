import { Dropdown } from "@shared-pom/dropdown";
import { expect, type Page } from "playwright/test";
import { viewTest } from "../view.fixture";

viewTest.use({
	startUrl: "/grouping-catalog",
	dir: new URL(".", import.meta.url),
	isolated: true,
});

const groupingTrigger = (page: Page) => page.getByTestId("catalog-view-add-grouping-trigger").nth(0);

const groupBy = async (page: Page, property: string) => {
	const dropdown = new Dropdown(page, groupingTrigger(page));
	await dropdown.open();
	await dropdown.findItemByTitle(property).then((item) => item.click());
};

/** Picking a value closes the grouping menu; the settings popover stays open and never covers the tree. */
const awaitGroupingApplied = async (page: Page) => {
	await expect(groupingTrigger(page)).toHaveAttribute("aria-expanded", "false");
};

const dragOnto = async (page: Page, source: string, target: string) => {
	const from = page.getByRole("navigation", { name: "Catalog navigation" }).getByText(source, { exact: true });
	const to = page.getByRole("navigation", { name: "Catalog navigation" }).getByText(target, { exact: true });

	const fromBox = await from.boundingBox();
	const toBox = await to.boundingBox();
	if (!fromBox || !toBox) throw new Error(`cannot drag ${source} onto ${target}: a row has no box`);

	await page.mouse.move(fromBox.x + fromBox.width / 2, fromBox.y + fromBox.height / 2);
	await page.mouse.down();
	// dnd-kit starts a drag only after the pointer travels its activation distance, and dnd-kit reads
	// positions from pointer moves, so the trip to the target is made in steps rather than one jump.
	await page.mouse.move(toBox.x + toBox.width / 2, toBox.y + toBox.height / 2, { steps: 12 });
	await page.mouse.move(toBox.x + toBox.width / 2, toBox.y + toBox.height / 2);
	await page.mouse.up();
};

viewTest.describe("Catalog view grouping", () => {
	viewTest(
		"grouping starts at by-parent and sits between filters and variables",
		async ({ sharedPage, openViewsPopover }) => {
			await openViewsPopover();
			const popover = sharedPage.getByRole("dialog");

			await expect(popover.getByText("By parent")).toBeVisible();

			// The section labels are uppercased by CSS, and innerText reports what is rendered.
			const sections = (await popover.innerText()).toLowerCase();
			expect(sections.indexOf("filters")).toBeLessThan(sections.indexOf("grouping"));
			expect(sections.indexOf("grouping")).toBeLessThan(sections.indexOf("variables"));
		},
	);

	viewTest(
		"by-parent is offered in the same menu as the catalog properties",
		async ({ sharedPage, openViewsPopover }) => {
			await openViewsPopover();

			const dropdown = new Dropdown(sharedPage, groupingTrigger(sharedPage));
			await dropdown.open();

			await dropdown.assertHasItem({ title: "By parent" });
			await dropdown.assertHasItem({ title: "Status" });
			await dropdown.assertHasItem({ title: "Teams" });
		},
	);

	viewTest(
		"grouping by a property replaces the folders with its values",
		async ({ catalogPage, sharedPage, openViewsPopover }) => {
			await openViewsPopover();
			await groupBy(sharedPage, "Status");
			await awaitGroupingApplied(sharedPage);

			const tree = catalogPage.articleTree;
			await expect(tree.getByText("Draft", { exact: true })).toBeVisible();
			await expect(tree.getByText("Done", { exact: true })).toBeVisible();
			await expect(tree.getByText("(empty)", { exact: true })).toBeVisible();
			await expect(tree.getByText("Install", { exact: true })).toBeVisible();
		},
	);

	viewTest(
		"an article carrying two values is listed under each of them",
		async ({ catalogPage, sharedPage, openViewsPopover }) => {
			await openViewsPopover();
			await groupBy(sharedPage, "Teams");
			await awaitGroupingApplied(sharedPage);

			const tree = catalogPage.articleTree;
			await expect(tree.getByText("Frontend", { exact: true })).toBeVisible();
			await expect(tree.getByText("Backend", { exact: true })).toBeVisible();
			await expect(tree.getByText("Rates", { exact: true })).toHaveCount(2);
			await expect(tree.getByText("Install", { exact: true })).toHaveCount(1);
		},
	);

	viewTest("a catalog stays editable while a view is applied", async ({ sharedPage, applyView }) => {
		await applyView();

		await expect(sharedPage.getByText("Add article", { exact: true })).toBeVisible();
	});

	viewTest("a group hides its articles when collapsed", async ({ catalogPage, sharedPage, openViewsPopover }) => {
		await openViewsPopover();
		await groupBy(sharedPage, "Status");
		await awaitGroupingApplied(sharedPage);

		const tree = catalogPage.articleTree;
		await expect(tree.getByText("Install", { exact: true })).toBeVisible();

		await catalogPage.navItemChevron("Draft").click();

		await expect(tree.getByText("Install", { exact: true })).toBeHidden();
	});

	viewTest(
		"dragging an article into another group writes the property",
		async ({ catalogPage, sharedPage, openViewsPopover }) => {
			await openViewsPopover();
			await groupBy(sharedPage, "Status");
			await awaitGroupingApplied(sharedPage);

			const tree = catalogPage.articleTree;
			await tree.getByText("Install", { exact: true }).click();
			await expect(sharedPage).toHaveURL(/install/);

			await dragOnto(sharedPage, "Install", "Done");

			await expect
				.poll(async () => (await catalogPage.currentArticleProps()).properties)
				.toContainEqual({ id: "st4tus", value: ["Done"] });
		},
	);
});
