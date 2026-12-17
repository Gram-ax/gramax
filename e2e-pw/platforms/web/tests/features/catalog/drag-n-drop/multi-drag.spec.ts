import { expect, type Page } from "@playwright/test";
import { articleActionsButton, dragInto, navItem, reveal, startDrag, sweepOver } from "@utils/catalogTree";
import { catalogTest } from "@web/fixtures/catalog.fixture";

declare global {
	interface Window {
		failNavigationSave?: () => void;
	}
}

const MAC_CHROME =
	"Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36";
const TOGGLE = "Meta";

const article = (title: string, order: number) => `---\ntitle: ${title}\norder: ${order}\n---\n\n${title}.\n`;
const multilingualContent = {
	source: {
		"_index.md": article("Source", 1),
		"first.md": article("First", 1),
		"second.md": article("Second", 2),
		"third.md": article("Third", 3),
	},
	target: {
		"_index.md": article("Target", 2),
		"inside.md": article("Inside", 1),
	},
};

catalogTest.use({
	startUrl: "/test-catalog",
	dir: new URL(".", import.meta.url),
	files: {
		"ml-drag": {
			"doc-root.yml": "title: ML Drag\nlanguage: ru\nsupportedLanguages:\n  - ru\n  - en\n",
			...multilingualContent,
			en: { "_index.md": "" },
		},
	},
	isolated: true,
	userAgent: MAC_CHROME,
});

const revealPath = async (page: Page, titles: string[]) => {
	for (let index = 1; index < titles.length; index++) await reveal(page, titles[index - 1], titles[index]);
};

const treeOrder = async (page: Page, titles: string[]): Promise<string[] | null> => {
	const tops = await Promise.all(
		titles.map((title) =>
			navItem(page, title)
				.boundingBox({ timeout: 500 })
				.then((box) => box?.y ?? null)
				.catch(() => null),
		),
	);
	if (tops.some((top) => top === null)) return null;
	return titles
		.map((title, index) => ({ title, top: tops[index]! }))
		.sort((left, right) => left.top - right.top)
		.map(({ title }) => title);
};

const expectTreeOrder = (page: Page, titles: string[]) => expect.poll(() => treeOrder(page, titles)).toEqual(titles);

const expectSelected = async (page: Page, titles: string[]) => {
	for (const title of titles) await expect(navItem(page, title)).toHaveAttribute("data-active", "true");
};

const expectNotSelected = async (page: Page, titles: string[]) => {
	for (const title of titles) await expect(navItem(page, title)).not.toHaveAttribute("data-active", "true");
};

const failNavigationSaveOnDemand = (page: Page) =>
	page.evaluate(async () => {
		const commands = await window.debug.commands();
		commands.catalog.updateNavigation.do = () =>
			new Promise((_, reject) => {
				window.failNavigationSave = () => reject(new Error("navigation save failed"));
			});
	});

catalogTest.describe("Dragging several rows of the navigation tree", () => {
	catalogTest("a nested section expands while its hover actions are open", async ({ sharedPage: page, basePage }) => {
		const previousWidth = await page.evaluate(() => {
			const previous = localStorage.getItem("SidebarsWidth");
			localStorage.setItem("SidebarsWidth", JSON.stringify({ state: { leftWidth: 285 }, version: 0 }));
			return previous;
		});
		try {
			await page.reload();
			await basePage.waitForLoad();
			await revealPath(page, ["Раздел 2 уровня", "Первый раздел 3 уровня", "Раздел 4 уровня", "Раздел 5 уровня"]);
			await articleActionsButton(page, "Раздел 5 уровня").hover();
			await reveal(page, "Раздел 5 уровня", "Статья 5 уровня");

			await articleActionsButton(page, "Раздел 5 уровня").click();
			await expect(page.getByRole("menu")).toBeVisible();
			await page.keyboard.press("Escape");
		} finally {
			await page.evaluate((previous) => {
				if (previous === null) localStorage.removeItem("SidebarsWidth");
				else localStorage.setItem("SidebarsWidth", previous);
			}, previousWidth);
		}
	});

	catalogTest("selects rows in two sections and drops them into a third", async ({ sharedPage: page }) => {
		await revealPath(page, ["Раздел 2 уровня", "Первый раздел 3 уровня", "Раздел 4 уровня"]);
		await reveal(page, "Раздел 2 уровня", "Второй раздел 3 уровня");
		await reveal(page, "Второй раздел 3 уровня", "Статья в другом разделе 2 уровня");
		await navItem(page, "Статья 2 уровня").click();
		await expect(page).toHaveURL(/FirstLevel\/FirstLevelArticle$/);

		await navItem(page, "Вторая статья 2 уровня").click({ modifiers: [TOGGLE] });
		await navItem(page, "Статья в другом разделе 2 уровня").click({ modifiers: [TOGGLE] });

		await expectSelected(page, ["Статья 2 уровня", "Вторая статья 2 уровня", "Статья в другом разделе 2 уровня"]);
		await expect(page).toHaveURL(/FirstLevel\/FirstLevelArticle$/);

		await startDrag(page, navItem(page, "Вторая статья 2 уровня"));
		await expect(page.getByText("+2", { exact: true })).toBeVisible();
		expect(await sweepOver(page, navItem(page, "Раздел 4 уровня")), "the section takes the drop").toBe(true);
		await page.mouse.up();

		await expect(page).toHaveURL(/SecondLevel\/FirstLevelArticle$/);
		await reveal(page, "Раздел 4 уровня", "Статья 4 уровня");
		await expectTreeOrder(page, [
			"Раздел 4 уровня",
			"Статья 2 уровня",
			"Вторая статья 2 уровня",
			"Статья в другом разделе 2 уровня",
			"Статья 4 уровня",
		]);
		await expectSelected(page, ["Статья 2 уровня"]);
		await expectNotSelected(page, ["Вторая статья 2 уровня", "Статья в другом разделе 2 уровня"]);
	});

	catalogTest("shift-click across a collapsed section drags it with its children", async ({ sharedPage: page }) => {
		await revealPath(page, ["Раздел 2 уровня", "Первый раздел 3 уровня", "Раздел 4 уровня", "Раздел 5 уровня"]);
		await expect(navItem(page, "Статья 5 уровня")).toBeHidden();
		await navItem(page, "Вторая статья 4 уровня").click();
		await expect(page).toHaveURL(/SecondLevel\/SecondLevelArticle2$/);

		await navItem(page, "Раздел 5 уровня").click({ modifiers: ["Shift"] });
		await expectSelected(page, ["Вторая статья 4 уровня", "Раздел 5 уровня"]);
		await expectNotSelected(page, ["Статья 4 уровня"]);

		await dragInto(page, navItem(page, "Раздел 5 уровня"), navItem(page, "Второй раздел 3 уровня"));

		await expect(page).toHaveURL(/OtherCategory\/SecondLevelArticle2$/);
		await reveal(page, "Раздел 5 уровня", "Статья 5 уровня");
		await expectTreeOrder(page, [
			"Второй раздел 3 уровня",
			"Вторая статья 4 уровня",
			"Раздел 5 уровня",
			"Статья 5 уровня",
			"Вторая статья 5 уровня",
			"Статья в другом разделе 2 уровня",
		]);
	});

	catalogTest("a section and its own article move as one", async ({ sharedPage: page }) => {
		await revealPath(page, ["Раздел 2 уровня", "Первый раздел 3 уровня", "Раздел 4 уровня", "Статья 4 уровня"]);
		await navItem(page, "Статья 4 уровня").click();
		await expect(page).toHaveURL(/FirstLevel\/SecondLevel\/SecondLevelArticle$/);
		await navItem(page, "Раздел 4 уровня").click({ modifiers: [TOGGLE] });
		await expectSelected(page, ["Статья 4 уровня", "Раздел 4 уровня"]);

		await dragInto(page, navItem(page, "Раздел 4 уровня"), navItem(page, "Второй раздел 3 уровня"));

		await expect(page).toHaveURL(/OtherCategory\/SecondLevel\/SecondLevelArticle$/);
		await reveal(page, "Раздел 4 уровня", "Статья 4 уровня");
		await expectTreeOrder(page, [
			"Второй раздел 3 уровня",
			"Раздел 4 уровня",
			"Статья 4 уровня",
			"Вторая статья 4 уровня",
			"Раздел 5 уровня",
			"Статья в другом разделе 2 уровня",
		]);
	});

	catalogTest(
		"escape and a plain click clear the selection; dragging an unselected row moves only it",
		async ({ sharedPage: page }) => {
			await revealPath(page, ["Раздел 2 уровня", "Первый раздел 3 уровня", "Статья 2 уровня"]);
			await reveal(page, "Раздел 2 уровня", "Второй раздел 3 уровня");
			await navItem(page, "Статья 2 уровня").click();
			await expect(page).toHaveURL(/FirstLevel\/FirstLevelArticle$/);

			await navItem(page, "Вторая статья 2 уровня").click({ modifiers: [TOGGLE] });
			await expectSelected(page, ["Вторая статья 2 уровня"]);
			await page.keyboard.press("Escape");
			await expectNotSelected(page, ["Вторая статья 2 уровня"]);
			await expectSelected(page, ["Статья 2 уровня"]);

			await navItem(page, "Вторая статья 2 уровня").click({ modifiers: [TOGGLE] });
			await expectSelected(page, ["Вторая статья 2 уровня"]);
			await navItem(page, "Вторая статья 2 уровня").click();
			await expect(page).toHaveURL(/FirstLevel\/FirstLevelArticle2$/);
			await expectNotSelected(page, ["Статья 2 уровня"]);

			await navItem(page, "Статья 2 уровня").click({ modifiers: [TOGGLE] });
			await expectSelected(page, ["Статья 2 уровня", "Вторая статья 2 уровня"]);

			await dragInto(page, navItem(page, "Раздел 4 уровня"), navItem(page, "Второй раздел 3 уровня"));

			await reveal(page, "Второй раздел 3 уровня", "Раздел 4 уровня");
			await expectTreeOrder(page, [
				"Первый раздел 3 уровня",
				"Статья 2 уровня",
				"Вторая статья 2 уровня",
				"Второй раздел 3 уровня",
				"Раздел 4 уровня",
				"Статья в другом разделе 2 уровня",
			]);
			await expectNotSelected(page, ["Статья 2 уровня"]);
		},
	);

	catalogTest("no drop target inside a dragged section, and the selection stays", async ({ sharedPage: page }) => {
		const tree = [
			"Первый раздел 3 уровня",
			"Статья 2 уровня",
			"Вторая статья 2 уровня",
			"Раздел 4 уровня",
			"Статья 4 уровня",
			"Вторая статья 4 уровня",
			"Раздел 5 уровня",
			"Статья 5 уровня",
		];
		await revealPath(page, ["Раздел 2 уровня", "Первый раздел 3 уровня", "Раздел 4 уровня", "Раздел 5 уровня"]);
		await reveal(page, "Раздел 5 уровня", "Статья 5 уровня");
		await navItem(page, "Статья 2 уровня").click();
		await expect(page).toHaveURL(/FirstLevel\/FirstLevelArticle$/);
		await navItem(page, "Раздел 4 уровня").click({ modifiers: [TOGGLE] });
		await expectSelected(page, ["Статья 2 уровня", "Раздел 4 уровня"]);

		await startDrag(page, navItem(page, "Статья 2 уровня"));
		expect(await sweepOver(page, navItem(page, "Статья 5 уровня")), "the row refuses the drop").toBe(false);
		await page.mouse.up();

		await expectSelected(page, ["Статья 2 уровня", "Раздел 4 уровня"]);
		await expectTreeOrder(page, tree);
		await expect(page).toHaveURL(/FirstLevel\/FirstLevelArticle$/);

		await startDrag(page, navItem(page, "Статья 2 уровня"));
		await page.keyboard.press("Escape");
		await expect(navItem(page, "Статья 2 уровня")).not.toHaveAttribute("aria-pressed", "true");
		// A person lets go of the button well after Escape, past the 50 ms in which dnd-kit swallows the click.
		// biome-ignore lint/plugin: the elapsed time is the condition under test — dnd-kit's click guard after a drag
		await page.waitForTimeout(200);
		await page.mouse.up();

		await expectSelected(page, ["Статья 2 уровня", "Раздел 4 уровня"]);
		await expectTreeOrder(page, tree);
	});

	catalogTest("failed save restores every row and keeps the selection", async ({ sharedPage: page }) => {
		const tree = [
			"Первый раздел 3 уровня",
			"Статья 2 уровня",
			"Вторая статья 2 уровня",
			"Раздел 4 уровня",
			"Второй раздел 3 уровня",
			"Статья в другом разделе 2 уровня",
		];
		await revealPath(page, ["Раздел 2 уровня", "Первый раздел 3 уровня", "Статья 2 уровня"]);
		await reveal(page, "Раздел 2 уровня", "Второй раздел 3 уровня");
		await reveal(page, "Второй раздел 3 уровня", "Статья в другом разделе 2 уровня");
		await navItem(page, "Статья 2 уровня").click();
		await expect(page).toHaveURL(/FirstLevel\/FirstLevelArticle$/);
		await navItem(page, "Статья в другом разделе 2 уровня").click({ modifiers: [TOGGLE] });
		await expectSelected(page, ["Статья 2 уровня", "Статья в другом разделе 2 уровня"]);
		await failNavigationSaveOnDemand(page);

		await dragInto(page, navItem(page, "Статья 2 уровня"), navItem(page, "Раздел 4 уровня"));
		await expectTreeOrder(page, [
			"Первый раздел 3 уровня",
			"Вторая статья 2 уровня",
			"Раздел 4 уровня",
			"Статья 2 уровня",
			"Статья в другом разделе 2 уровня",
			"Второй раздел 3 уровня",
		]);

		await page.evaluate(() => window.failNavigationSave!());

		const error = page.getByRole("dialog", { name: "The action was not completed" });
		await expect(error).toBeVisible();
		await error.getByRole("button", { name: "Close", exact: true }).click();
		await expect(error).toBeHidden();
		await expectTreeOrder(page, tree);
		await expectSelected(page, ["Статья 2 уровня", "Статья в другом разделе 2 уровня"]);
	});
});

catalogTest.describe("Dragging several rows of a multilingual catalog", () => {
	catalogTest("one language warning per drop", async ({ catalogPage, sharedPage: page }) => {
		await catalogPage.goto("/ml-drag");
		const warning = page.getByRole("alertdialog", { name: "Changes will apply to all languages" });
		await reveal(page, "Source", "First");
		await reveal(page, "Target", "Inside");
		await navItem(page, "First").click();
		await expect(page).toHaveURL(/source\/first$/);
		await navItem(page, "Third").click({ modifiers: ["Shift"] });
		await expectSelected(page, ["First", "Second", "Third"]);

		await dragInto(page, navItem(page, "First"), navItem(page, "Target"));

		await expect(warning).toHaveCount(1);
		await warning.getByRole("button", { name: "Continue" }).click();

		await expectTreeOrder(page, ["Target", "First", "Second", "Third", "Inside"]);
		await expect(page).toHaveURL(/target\/first$/);
		await expect(warning).toHaveCount(0);
		await expectNotSelected(page, ["Second", "Third"]);
	});
});
