import { expect } from "@playwright/test";
import { catalogTest } from "@web/fixtures/catalog.fixture";

// A kanban wider than the article and taller than the screen keeps its horizontal scrollbar above the
// article toolbar, the same way a wide table does.

const STATES = ["open", "analysis", "arev", "dev", "test", "devrev", "porev", "done"];
const ARTICLES = 120;
const TOOLBAR_GAP = 4;

const article = (index: number) =>
	`---\ntitle: Task ${index}\nproperties:\n  - id: State\n    value:\n      - ${STATES[index % STATES.length]}\n---\n\nTask ${index} text\n`;

catalogTest.use({
	startUrl: "/view-kanban-scrollbar/board",
	files: {
		"view-kanban-scrollbar": {
			"doc-root.yml": `title: View Kanban Scrollbar\nproperties:\n  - id: State\n    name: State\n    type: Enum\n    values:\n${STATES.map((state) => `      - ${state}`).join("\n")}\n`,
			board: {
				"_index.md":
					'---\ntitle: Board\n---\n\n<view defs="hierarchy=none" groupby="State" display="Kanban"/>\n',
				...Object.fromEntries(Array.from({ length: ARTICLES }, (_, i) => [`task-${i}.md`, article(i)])),
			},
		},
	},
});

catalogTest("a kanban keeps its scrollbar above the toolbar and scrolls with it", async ({ basePage, sharedPage }) => {
	await sharedPage.setViewportSize({ width: 1300, height: 700 });
	await basePage.waitForLoad();
	await expect(sharedPage.getByTestId("article-editor").getByText("Task 0", { exact: true })).toBeVisible();

	const bar = sharedPage.getByTestId("sticky-scrollbar");
	await expect(bar).toHaveCount(1);

	const measure = () =>
		sharedPage.evaluate(() => {
			const track = document.querySelector<HTMLElement>("[data-testid=sticky-scrollbar]");
			const scroll = track.parentElement.querySelector<HTMLElement>(":scope > .scrollableContent");
			return {
				bar: track.getBoundingClientRect().toJSON() as DOMRect,
				scroll: scroll.getBoundingClientRect().toJSON() as DOMRect,
				scrollLeft: scroll.scrollLeft,
				toolbarTop: document.querySelector<HTMLElement>("[data-toolbar=bottom]").getBoundingClientRect().top,
			};
		});

	await expect(async () => {
		const { bar, scroll, toolbarTop } = await measure();
		expect(scroll.bottom).toBeGreaterThan(toolbarTop);
		expect(bar.bottom).toBeCloseTo(toolbarTop - TOOLBAR_GAP, 0);
	}).toPass();

	await bar.evaluate((track) => {
		track.scrollLeft = 250;
	});
	await expect.poll(async () => (await measure()).scrollLeft).toBe(250);
});
