import { expect } from "@playwright/test";
import { addSubArticleButton, articleActionsButton, navItem } from "@utils/catalogTree";
import { catalogTest } from "@web/fixtures/catalog.fixture";

// A section whose title fills the row keeps its expand chevron where the cursor aims: the hover-only
// "+" and "…" buttons appear beside it instead of pushing it aside (GitHub #924).

const LONG_TITLE = "Publish to Gramax Cloud and keep the published catalog in sync with the repository";
const SHORT_TITLE = "Tariffs";
const LONG_ARTICLE_TITLE = "An article without children whose title is longer than the navigation row";

catalogTest.use({
	startUrl: "/nav-chevron/start",
	files: {
		"nav-chevron": {
			"doc-root.yml": "title: Nav Chevron\n",
			"start.md": "---\ntitle: Start\norder: 1\n---\n\nstub\n",
			section: {
				"_index.md": `---\ntitle: ${LONG_TITLE}\norder: 2\n---\n\nsection\n`,
				"child.md": "---\ntitle: Child\n---\n\nchild\n",
			},
			short: {
				"_index.md": `---\ntitle: ${SHORT_TITLE}\norder: 3\n---\n\nsection\n`,
				"card.md": "---\ntitle: Card\n---\n\ncard\n",
			},
			"long-article.md": `---\ntitle: ${LONG_ARTICLE_TITLE}\norder: 4\n---\n\nstub\n`,
		},
	},
});

catalogTest(
	"a long section title runs to the row's end while its buttons are hidden",
	async ({ basePage, sharedPage }) => {
		await basePage.waitForLoad();
		const row = navItem(sharedPage, LONG_TITLE);
		const chevron = row.getByRole("button", { name: /^(Expand|Collapse)$/ });
		await navItem(sharedPage, "Start").hover();
		await expect(row.getByTestId("navigation-tree-actions")).toHaveCount(0);

		const rowContentRight = await row.evaluate(
			(el) => el.getBoundingClientRect().right - parseFloat(getComputedStyle(el).paddingRight),
		);
		const chevronBox = await chevron.boundingBox();
		expect(
			(chevronBox?.x ?? 0) + (chevronBox?.width ?? 0),
			"no empty space is held for the hidden buttons",
		).toBeCloseTo(rowContentRight, 0);
	},
);

catalogTest("the expand chevron of a long section title stays put on hover", async ({ basePage, sharedPage }) => {
	await basePage.waitForLoad();
	const row = navItem(sharedPage, LONG_TITLE);
	const chevron = row.getByRole("button", { name: /^(Expand|Collapse)$/ });
	await expect(chevron).toBeVisible();

	await navItem(sharedPage, "Start").hover();
	const before = await chevron.boundingBox();

	await row.hover();
	await expect(addSubArticleButton(sharedPage, LONG_TITLE)).toBeVisible();
	await expect(articleActionsButton(sharedPage, LONG_TITLE)).toBeVisible();
	const actions = row.getByTestId("navigation-tree-actions");
	await expect
		.poll(() => actions.evaluate((el) => el.getBoundingClientRect().width === el.scrollWidth), {
			message: "the actions finished opening",
		})
		.toBe(true);

	const after = await chevron.boundingBox();
	expect(after?.x, "the chevron keeps its horizontal position").toBeCloseTo(before?.x ?? Number.NaN, 0);
	expect(after?.y, "the chevron keeps its vertical position").toBeCloseTo(before?.y ?? Number.NaN, 0);
});

for (const title of [LONG_TITLE, SHORT_TITLE, LONG_ARTICLE_TITLE]) {
	catalogTest(`hovering "${title}" moves neither its title nor its chevron`, async ({ basePage, sharedPage }) => {
		await basePage.waitForLoad();
		const row = navItem(sharedPage, title);
		const text = row.getByText(title, { exact: true });
		const chevron = row.getByRole("button", { name: /^(Expand|Collapse)$/ });
		const hasChevron = (await chevron.count()) > 0;
		// Where the title starts, not how wide its box is: a cut-off title's box reaches on to the next thing in
		// the row so its fade ends there, and the hover buttons are that next thing.
		const layout = async () => {
			const box = await text.boundingBox();
			return {
				text: box && { x: box.x, y: box.y, height: box.height },
				chevron: hasChevron ? await chevron.boundingBox() : null,
			};
		};

		await navItem(sharedPage, "Start").hover();
		const before = await layout();

		await row.hover();
		await expect(articleActionsButton(sharedPage, title)).toBeVisible();
		const actions = row.getByTestId("navigation-tree-actions");
		await expect
			.poll(() => actions.evaluate((el) => el.getBoundingClientRect().width === el.scrollWidth), {
				message: "the actions finished opening",
			})
			.toBe(true);

		expect(await layout(), "the row lays out as it did before the hover").toEqual(before);
		expect(
			await articleActionsButton(sharedPage, title).evaluate((button) => {
				const box = button.getBoundingClientRect();
				return button.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
			}),
			"the buttons lie on top of the title, not under it",
		).toBe(true);

		await articleActionsButton(sharedPage, title).click();
		await expect(sharedPage.getByRole("menu"), "the actions button opens its menu").toBeVisible();
		await sharedPage.keyboard.press("Escape");
	});
}
