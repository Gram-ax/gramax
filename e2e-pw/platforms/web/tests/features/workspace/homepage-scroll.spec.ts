import { expect, type Locator, type Page } from "@playwright/test";
import { evaluateOnApp } from "@utils/app";
import { homeTest } from "@web/fixtures/home.fixture";
import CatalogPage from "@web/pom/catalog.page";
import type { HomePage } from "@web/pom/home.page";

const catalogFiles = (title: string) => ({
	"doc-root.yml": `title: ${title}\n`,
	"index.md": `---\ntitle: ${title}\n---\n\n${title} body`,
});

const catalogRange = (prefix: string, label: string, count: number) =>
	Object.fromEntries(
		Array.from({ length: count }, (_, i) => [`${prefix}-${i + 1}`, catalogFiles(`${label} ${i + 1}`)]),
	);

const catalogListYaml = (names: string[], indent: string) =>
	names.map((name) => `${indent}- type: catalog\n${indent}  name: ${name}`).join("\n");

const DOCS_CATALOGS = Array.from({ length: 10 }, (_, i) => `docs-${i + 1}`);
// enough cards for the folder page itself to scroll
const GUIDE_CATALOGS = Array.from({ length: 24 }, (_, i) => `guides-${i + 1}`);
const ROOT_CATALOGS = Array.from({ length: 10 }, (_, i) => `root-${i + 1}`);
const MISC_CATALOGS = ["misc-1", "misc-2"];

// Canonical `layout.items` format: a section (`docs`) with ten catalogs and a nested folder
// (`guides`), a one-catalog section (`archive`) that starts below the first screen, plus ten
// root-level catalogs and a root-level folder (`misc`) that become the "uncategorized" group.
// Catalog directories live flat at the workspace root, as elsewhere in this suite — the layout is
// what places them, not their location on disk.
const workspaceYaml = `name: Scroll workspace
layout:
  items:
    - type: section
      id: docs
      title: Documentation
      view: section
      items:
${catalogListYaml(DOCS_CATALOGS, "        ")}
        - type: section
          id: guides
          title: Guides
          view: folder
          items:
${catalogListYaml(GUIDE_CATALOGS, "            ")}
${catalogListYaml(ROOT_CATALOGS, "    ")}
    - type: section
      id: misc
      title: Misc
      view: folder
      items:
${catalogListYaml(MISC_CATALOGS, "        ")}
    - type: section
      id: archive
      title: Archive
      view: section
      items:
${catalogListYaml(["archive-1"], "        ")}
`;

homeTest.use({
	isolated: true,
	files: {
		"workspace.yaml": workspaceYaml,
		...catalogRange("docs", "Docs", 10),
		...catalogRange("guides", "Guide", 24),
		...catalogRange("root", "Root", 10),
		...catalogRange("misc", "Misc", 2),
		...catalogRange("archive", "Archive", 1),
	},
});

// A card's name carries its status badge ("Docs 1 Catalog is not published yet"), so match the title as a whole word.
const catalogButton = (page: Page, title: string) => page.getByRole("button", { name: new RegExp(`^${title}(\\s|$)`) });
const folderTitleText = (page: Page, title: string) => page.getByText(title, { exact: true });
const backButton = (page: Page) => page.getByRole("button", { name: "Back", exact: true });
const homeButton = (page: Page) => page.getByRole("button", { name: "Home", exact: true });

const enterEditMode = async (page: Page) => {
	await page.getByRole("button", { name: "Account" }).click();
	await page.getByText("Configure home view", { exact: true }).click();
	await expect(page.getByText("Editing personal view", { exact: true })).toBeVisible();
	// the draggable layer replaces the static one a moment later; its handles are what a drag needs
	await expect(page.getByRole("button", { name: "Move section" }).first()).toBeVisible();
};

// dnd-kit swallows clicks for 50 ms after a drop; a timer set later fires later, so a click after it is delivered.
const outlastDndClickGuard = (page: Page) =>
	page.evaluate(() => new Promise<void>((resolve) => setTimeout(resolve, 60)));

// The card center is the merge zone: dropping one catalog there creates a folder of both.
const dragOntoCenter = async (page: Page, source: Locator, target: Locator) => {
	const sourceBox = await source.boundingBox();
	const targetBox = await target.boundingBox();
	if (!sourceBox || !targetBox) throw new Error("drag: source or target is not attached");

	await page.mouse.move(sourceBox.x + sourceBox.width / 2, sourceBox.y + sourceBox.height / 2);
	await page.mouse.down();
	await page.mouse.move(sourceBox.x + sourceBox.width / 2, sourceBox.y + sourceBox.height / 2 + 12, { steps: 4 });
	await page.mouse.move(targetBox.x + targetBox.width / 2, targetBox.y + targetBox.height / 2, { steps: 12 });
	await page.mouse.up();
	await outlastDndClickGuard(page);
};

/** Flushes any pending layout effect and lets one frame paint, without guessing at a duration. */
const nextFrame = (page: Page) =>
	page.evaluate(
		() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
	);

/**
 * The position is applied synchronously in a layout effect, with no animation: the value read right
 * after the screen appears is already final. Reading it again after a real paint is what proves
 * nothing drifts afterward — a debounce, a `scrollIntoView`, or a missed layout pass would show up
 * as a second value different from the first.
 */
const assertScrollTopHolds = async (page: Page, homePage: HomePage, expected: number) => {
	const immediate = await homePage.getScrollTop();
	expect(Math.abs(immediate - expected)).toBeLessThanOrEqual(1);
	await nextFrame(page);
	expect(await homePage.getScrollTop()).toBe(immediate);
};

const PLACES = [
	{ place: "section", catalogTitle: "Docs 10", folderLabel: "Guides", folderPath: "/home/docs/guides" },
	{ place: "uncategorized", catalogTitle: "Root 10", folderLabel: "Misc", folderPath: "/home/misc" },
] as const;

homeTest.describe("Homepage scroll restoration", () => {
	// `sharedPage`/`sharedContext` are worker-scoped, so a viewport change here would otherwise leak
	// into whichever spec runs next in this worker.
	let viewport: { width: number; height: number } | null = null;

	homeTest.beforeEach(async ({ sharedPage }) => {
		viewport = sharedPage.viewportSize();
		await sharedPage.setViewportSize({ width: 1280, height: 640 });
	});

	homeTest.afterEach(async ({ sharedPage }) => {
		if (viewport) await sharedPage.setViewportSize(viewport);
	});

	for (const { place, catalogTitle, folderLabel, folderPath } of PLACES) {
		homeTest(
			`restores the ${place} position after opening a catalog and returning through the home button`,
			async ({ homePage, sharedPage }) => {
				await homePage.scrollToCard(catalogButton(sharedPage, catalogTitle));
				const savedTop = await homePage.getScrollTop();
				expect(savedTop).toBeGreaterThan(0);

				await catalogButton(sharedPage, catalogTitle).click();
				await expect(sharedPage.getByText(`${catalogTitle} body`)).toBeVisible();

				await homeButton(sharedPage).click();
				await assertScrollTopHolds(sharedPage, homePage, savedTop);
				await expect(catalogButton(sharedPage, catalogTitle)).toBeInViewport();
			},
		);

		homeTest(
			`restores the ${place} position after opening a catalog and going back`,
			async ({ homePage, sharedPage }) => {
				await homePage.scrollToCard(catalogButton(sharedPage, catalogTitle));
				const savedTop = await homePage.getScrollTop();
				expect(savedTop).toBeGreaterThan(0);

				await catalogButton(sharedPage, catalogTitle).click();
				await expect(sharedPage.getByText(`${catalogTitle} body`)).toBeVisible();

				await sharedPage.goBack();
				await assertScrollTopHolds(sharedPage, homePage, savedTop);
				await expect(catalogButton(sharedPage, catalogTitle)).toBeInViewport();
			},
		);

		homeTest(
			`opens the ${place} folder at the top and restores the ${place} position on back`,
			async ({ homePage, sharedPage }) => {
				await homePage.scrollToCard(folderTitleText(sharedPage, folderLabel));
				const savedTop = await homePage.getScrollTop();
				expect(savedTop).toBeGreaterThan(0);

				await folderTitleText(sharedPage, folderLabel).click();
				await expect(backButton(sharedPage)).toBeVisible();
				expect(await homePage.getScrollTop()).toBe(0);

				await backButton(sharedPage).click();
				await assertScrollTopHolds(sharedPage, homePage, savedTop);
				await expect(folderTitleText(sharedPage, folderLabel)).toBeInViewport();
			},
		);

		homeTest(
			`reveals the ${place} folder card when opened by direct link and gone back`,
			async ({ homePage, sharedPage }) => {
				await homePage.goto(folderPath);
				await expect(backButton(sharedPage)).toBeVisible();

				await backButton(sharedPage).click();
				await expect(folderTitleText(sharedPage, folderLabel)).toBeInViewport();
			},
		);
	}

	homeTest.describe("inside a folder", () => {
		const openGuidesAtLastCard = async (page: Page, homePage: HomePage) => {
			await folderTitleText(page, "Guides").click();
			await expect(backButton(page)).toBeVisible();
			await homePage.scrollToCard(catalogButton(page, "Guide 24"));
			const folderTop = await homePage.getScrollTop();
			expect(folderTop).toBeGreaterThan(0);
			return folderTop;
		};

		homeTest("opens at the top again after going back home", async ({ homePage, sharedPage }) => {
			await openGuidesAtLastCard(sharedPage, homePage);

			await backButton(sharedPage).click();
			await expect(folderTitleText(sharedPage, "Guides")).toBeInViewport();

			await folderTitleText(sharedPage, "Guides").click();
			await expect(backButton(sharedPage)).toBeVisible();
			await assertScrollTopHolds(sharedPage, homePage, 0);
		});

		homeTest(
			"restores its position after leaving a catalog through the home button",
			async ({ homePage, sharedPage }) => {
				const folderTop = await openGuidesAtLastCard(sharedPage, homePage);
				await catalogButton(sharedPage, "Guide 24").click();
				await expect(sharedPage.getByText("Guide 24 body")).toBeVisible();

				await homeButton(sharedPage).click();
				await homePage.assertUrl("/home/docs/guides");
				await assertScrollTopHolds(sharedPage, homePage, folderTop);
				await expect(catalogButton(sharedPage, "Guide 24")).toBeInViewport();
			},
		);

		homeTest("restores its position after opening a catalog and going back", async ({ homePage, sharedPage }) => {
			const folderTop = await openGuidesAtLastCard(sharedPage, homePage);
			await catalogButton(sharedPage, "Guide 24").click();
			await expect(sharedPage.getByText("Guide 24 body")).toBeVisible();

			await sharedPage.goBack();
			await assertScrollTopHolds(sharedPage, homePage, folderTop);
			await expect(catalogButton(sharedPage, "Guide 24")).toBeInViewport();
		});
	});

	homeTest(
		"restores a small scroll when the opened card is also visible at the top",
		async ({ homePage, sharedPage }) => {
			await homePage.scrollTo(120);
			expect(await homePage.getScrollTop()).toBe(120);
			await expect(catalogButton(sharedPage, "Docs 1")).toBeInViewport();

			await catalogButton(sharedPage, "Docs 1").click();
			await expect(sharedPage.getByText("Docs 1 body")).toBeVisible();

			await homeButton(sharedPage).click();
			await assertScrollTopHolds(sharedPage, homePage, 120);
		},
	);

	homeTest("smooth-scrolls to the section header for a direct section link", async ({ homePage, sharedPage }) => {
		await homePage.goto("/home/archive");
		await expect(sharedPage.getByText("Archive", { exact: true })).toBeInViewport();
		await expect.poll(() => homePage.getScrollTop(), "the page scrolled down to the section").toBeGreaterThan(0);
	});

	homeTest(
		"restores the position with the favorites group shown above",
		async ({ homePage, sharedPage, baseURL }) => {
			await catalogButton(sharedPage, "Docs 1").click();
			await expect(sharedPage.getByText("Docs 1 body")).toBeVisible();
			const actions = await new CatalogPage(sharedPage, baseURL!).getCatalogActions();
			await actions.open();
			await (await actions.findItemByTitle("Add to favorite")).click();
			await homeButton(sharedPage).click();
			await expect(sharedPage.getByText("Favorite", { exact: true })).toBeVisible();

			await homePage.scrollToCard(catalogButton(sharedPage, "Docs 10"));
			const savedTop = await homePage.getScrollTop();
			expect(savedTop).toBeGreaterThan(0);

			await catalogButton(sharedPage, "Docs 10").click();
			await expect(sharedPage.getByText("Docs 10 body")).toBeVisible();

			await homeButton(sharedPage).click();
			await assertScrollTopHolds(sharedPage, homePage, savedTop);
			await expect(catalogButton(sharedPage, "Docs 10")).toBeInViewport();
		},
	);

	homeTest(
		"opens a new folder in edit mode at the top and restores the position on back",
		async ({ homePage, sharedPage }) => {
			await enterEditMode(sharedPage);
			await homePage.scrollToCard(catalogButton(sharedPage, "Docs 10").first());
			await dragOntoCenter(
				sharedPage,
				catalogButton(sharedPage, "Docs 9").first(),
				catalogButton(sharedPage, "Docs 10").first(),
			);
			const newFolder = folderTitleText(sharedPage, "Docs 10 & Docs 9");
			await expect(newFolder).toBeVisible();
			const savedTop = await homePage.getScrollTop();
			expect(savedTop).toBeGreaterThan(0);

			await newFolder.click();
			await expect(backButton(sharedPage)).toBeVisible();
			expect(await homePage.getScrollTop()).toBe(0);

			await backButton(sharedPage).click();
			await assertScrollTopHolds(sharedPage, homePage, savedTop);
			await expect(newFolder).toBeInViewport();
		},
	);

	homeTest(
		"opens a saved folder in edit mode at the top and restores the position on back",
		async ({ homePage, sharedPage }) => {
			await enterEditMode(sharedPage);
			await homePage.scrollToCard(folderTitleText(sharedPage, "Guides"));
			const savedTop = await homePage.getScrollTop();
			expect(savedTop).toBeGreaterThan(0);

			await folderTitleText(sharedPage, "Guides").click();
			await expect(backButton(sharedPage)).toBeVisible();
			expect(await homePage.getScrollTop()).toBe(0);

			await backButton(sharedPage).click();
			await assertScrollTopHolds(sharedPage, homePage, savedTop);
			await expect(folderTitleText(sharedPage, "Guides")).toBeInViewport();
		},
	);

	homeTest.describe("across workspaces", () => {
		let homeWorkspacePath: string;

		homeTest.beforeEach(async ({ sharedPage }) => {
			homeWorkspacePath = await evaluateOnApp(
				sharedPage,
				async () => {
					const { wm } = await window.app!;
					return wm.current().path();
				},
				undefined,
			);
		});

		// The browser context is worker-scoped: the added workspace would outlive this test otherwise.
		homeTest.afterEach(async ({ sharedPage }) => {
			await evaluateOnApp(
				sharedPage,
				async (path) => {
					const { wm } = await window.app!;
					await wm.setWorkspace(path);
					for (const other of wm.workspaces()) {
						if (other.path !== path) await wm.removeWorkspace(other.path);
					}
				},
				homeWorkspacePath,
			);
			await sharedPage.reload({ waitUntil: "domcontentloaded" });
		});

		homeTest("opens at the top after visiting another workspace", async ({ homePage, sharedPage }) => {
			await homePage.scrollToCard(catalogButton(sharedPage, "Docs 10"));
			expect(await homePage.getScrollTop()).toBeGreaterThan(0);

			const [workspace, dropdown] = await homePage.topBar.getSwitchWorkspace();
			await dropdown.open();
			await (await dropdown.findItemByTitle("Add space")).click();
			await homePage.modal.getByPlaceholder("Enter a name").fill("Second space");
			await homePage.modal.getByRole("button", { name: "Save" }).click();
			await workspace.assertCurrentWorkspace({ name: "Second space" });

			await dropdown.open();
			await (await dropdown.findItemByTitle("Scroll workspace")).click();
			await workspace.assertCurrentWorkspace({ name: "Scroll workspace" });
			await expect(catalogButton(sharedPage, "Docs 1")).toBeVisible();

			await assertScrollTopHolds(sharedPage, homePage, 0);
		});
	});
});
