import { expect, type Page } from "@playwright/test";
import { navItem } from "@utils/catalogTree";
import { catalogTest } from "@web/fixtures/catalog.fixture";

const multiRootCatalogFiles = {
	"multi-root": {
		"doc-root.yml": "title: Multi Root\nsyntax: MarkdownIt\nsupportedLanguages: []\n",
		"_index.md": "---\ntitle: Root Article\n---\n\nRoot content.\n",
		"must-stay-closed": {
			"_index.md": "---\ntitle: Must Stay Closed\n---\n\nMust stay closed content.\n",
			"child-one": {
				"_index.md": "---\ntitle: Child One\n---\n\nChild one content.\n",
				"grand-child.md": "---\ntitle: Grand Child One\n---\n\nGrand child content.\n",
			},
			"child-two": {
				"_index.md": "---\ntitle: Child Two\n---\n\nChild two content.\n",
				"grand-child.md": "---\ntitle: Grand Child Two\n---\n\nGrand child content.\n",
			},
			"loose-article.md": "---\ntitle: Loose Article\n---\n\nLoose article content.\n",
		},
		"for-testing": {
			"_index.md": "---\ntitle: For Testing\n---\n\nFor testing content.\n",
			"leaf.md": "---\ntitle: For Testing Leaf\n---\n\nLeaf content.\n",
		},
	},
};

const MUST_STAY_CLOSED_PATH = "multi-root/must-stay-closed/_index.md";
const FOR_TESTING_PATH = "multi-root/for-testing/_index.md";
const CHILD_ONE_PATH = "multi-root/must-stay-closed/child-one/_index.md";
const CHILD_TWO_PATH = "multi-root/must-stay-closed/child-two/_index.md";

catalogTest.use({
	startUrl: "/multi-root",
	files: multiRootCatalogFiles,
	isolated: true,
});

const toggle = (page: Page, title: string) => navItem(page, title).getByRole("button", { name: /^(Expand|Collapse)$/ });

catalogTest.describe("Multi-root left tree state", () => {
	catalogTest.describe.configure({ mode: "serial" });

	catalogTest.beforeEach(async ({ catalogPage }) => {
		await catalogPage.goto("/-/-/-/-/multi-root/must-stay-closed");
	});

	catalogTest(
		"regression: collapsed sibling root stays collapsed when navigating to other root",
		async ({ catalogPage, sharedPage }) => {
			await expect(navItem(sharedPage, "Must Stay Closed")).toBeVisible();
			await expect(navItem(sharedPage, "Child One")).toBeVisible();
			await expect(navItem(sharedPage, "Child Two")).toBeVisible();

			await toggle(sharedPage, "Must Stay Closed").click();
			await expect(navItem(sharedPage, "Child One")).not.toBeVisible();
			await expect(navItem(sharedPage, "Child Two")).not.toBeVisible();

			await expect.poll(() => catalogPage.getNavTreeState("multi-root")).not.toContain(MUST_STAY_CLOSED_PATH);

			await navItem(sharedPage, "For Testing").click();
			await sharedPage.waitForURL(/for-testing/);

			await expect(navItem(sharedPage, "For Testing Leaf")).toBeVisible();
			await expect(navItem(sharedPage, "Child One")).not.toBeVisible();
			await expect(navItem(sharedPage, "Child Two")).not.toBeVisible();
			await expect.poll(() => catalogPage.getNavTreeState("multi-root")).not.toContain(MUST_STAY_CLOSED_PATH);
		},
	);

	catalogTest(
		"collapsed sibling root stays collapsed after expanding-then-collapsing a child",
		async ({ catalogPage, sharedPage }) => {
			await toggle(sharedPage, "Child One").click();
			await expect(navItem(sharedPage, "Grand Child One")).toBeVisible();
			await expect.poll(() => catalogPage.getNavTreeState("multi-root")).toContain(CHILD_ONE_PATH);

			await toggle(sharedPage, "Must Stay Closed").click();
			await expect(navItem(sharedPage, "Child One")).not.toBeVisible();
			await expect.poll(() => catalogPage.getNavTreeState("multi-root")).not.toContain(MUST_STAY_CLOSED_PATH);
			await expect.poll(() => catalogPage.getNavTreeState("multi-root")).not.toContain(CHILD_ONE_PATH);

			await navItem(sharedPage, "For Testing").click();
			await sharedPage.waitForURL(/for-testing/);

			await expect(navItem(sharedPage, "Child One")).not.toBeVisible();
			await expect.poll(() => catalogPage.getNavTreeState("multi-root")).not.toContain(MUST_STAY_CLOSED_PATH);
		},
	);

	catalogTest("collapsed root persists across reload AND across navigation", async ({ catalogPage, sharedPage }) => {
		await toggle(sharedPage, "Must Stay Closed").click();
		await expect(navItem(sharedPage, "Child One")).not.toBeVisible();
		await expect.poll(() => catalogPage.getNavTreeState("multi-root")).not.toContain(MUST_STAY_CLOSED_PATH);

		await sharedPage.reload();
		await expect(navItem(sharedPage, "Child One")).not.toBeVisible();

		await navItem(sharedPage, "For Testing").click();
		await sharedPage.waitForURL(/for-testing/);
		await expect(navItem(sharedPage, "Child One")).not.toBeVisible();

		await sharedPage.reload();
		await expect(navItem(sharedPage, "Child One")).not.toBeVisible();
	});

	catalogTest(
		"direct navigation temporarily reveals a deep leaf without replacing the saved collapse state",
		async ({ catalogPage, sharedPage }) => {
			await toggle(sharedPage, "Must Stay Closed").click();
			await expect(navItem(sharedPage, "Child One")).not.toBeVisible();
			await expect.poll(() => catalogPage.getNavTreeState("multi-root")).not.toContain(MUST_STAY_CLOSED_PATH);

			await catalogPage.goto("/-/-/-/-/multi-root/must-stay-closed/child-one/grand-child");

			await expect(navItem(sharedPage, "Grand Child One")).toBeVisible();
			await expect(navItem(sharedPage, "Child One")).toBeVisible();
			await expect(navItem(sharedPage, "Grand Child Two")).not.toBeVisible();

			await navItem(sharedPage, "For Testing").click();
			await sharedPage.waitForURL(/for-testing/);

			await expect(navItem(sharedPage, "Grand Child One")).not.toBeVisible();
			await expect(navItem(sharedPage, "Grand Child Two")).not.toBeVisible();
		},
	);

	catalogTest("expanding both roots then collapsing one preserves the other", async ({ catalogPage, sharedPage }) => {
		await expect(navItem(sharedPage, "For Testing Leaf")).toBeVisible();
		await expect(navItem(sharedPage, "Child One")).toBeVisible();

		await toggle(sharedPage, "Must Stay Closed").click();
		await expect(navItem(sharedPage, "Child One")).not.toBeVisible();
		await expect(navItem(sharedPage, "For Testing Leaf")).toBeVisible();
		await expect.poll(() => catalogPage.getNavTreeState("multi-root")).not.toContain(MUST_STAY_CLOSED_PATH);

		await sharedPage.reload();
		await expect(navItem(sharedPage, "For Testing Leaf")).toBeVisible();
		await expect(navItem(sharedPage, "Child One")).not.toBeVisible();

		await toggle(sharedPage, "Must Stay Closed").click();
		await expect(navItem(sharedPage, "Child One")).toBeVisible();
		await expect(navItem(sharedPage, "For Testing Leaf")).toBeVisible();

		await toggle(sharedPage, "For Testing").click();
		await expect(navItem(sharedPage, "For Testing Leaf")).not.toBeVisible();
		await expect(navItem(sharedPage, "Child One")).toBeVisible();
		await expect.poll(() => catalogPage.getNavTreeState("multi-root")).not.toContain(FOR_TESTING_PATH);
	});

	catalogTest(
		"collapsing a root removes ALL descendants (not only direct children) from saved state",
		async ({ catalogPage, sharedPage }) => {
			await toggle(sharedPage, "Child One").click();
			await expect(navItem(sharedPage, "Grand Child One")).toBeVisible();
			await toggle(sharedPage, "Child Two").click();
			await expect(navItem(sharedPage, "Grand Child Two")).toBeVisible();

			await expect.poll(() => catalogPage.getNavTreeState("multi-root")).toContain(CHILD_ONE_PATH);
			await expect.poll(() => catalogPage.getNavTreeState("multi-root")).toContain(CHILD_TWO_PATH);

			await toggle(sharedPage, "Must Stay Closed").click();

			await expect.poll(() => catalogPage.getNavTreeState("multi-root")).not.toContain(MUST_STAY_CLOSED_PATH);
			await expect.poll(() => catalogPage.getNavTreeState("multi-root")).not.toContain(CHILD_ONE_PATH);
			await expect.poll(() => catalogPage.getNavTreeState("multi-root")).not.toContain(CHILD_TWO_PATH);
		},
	);

	catalogTest(
		"re-expanding a previously-collapsed root does NOT magically restore inner expanded children",
		async ({ catalogPage, sharedPage }) => {
			await toggle(sharedPage, "Child One").click();
			await expect(navItem(sharedPage, "Grand Child One")).toBeVisible();

			await toggle(sharedPage, "Must Stay Closed").click();
			await expect(navItem(sharedPage, "Child One")).not.toBeVisible();

			await toggle(sharedPage, "Must Stay Closed").click();
			await expect(navItem(sharedPage, "Child One")).toBeVisible();
			await expect(navItem(sharedPage, "Grand Child One")).not.toBeVisible();

			await expect.poll(() => catalogPage.getNavTreeState("multi-root")).toContain(MUST_STAY_CLOSED_PATH);
			await expect.poll(() => catalogPage.getNavTreeState("multi-root")).not.toContain(CHILD_ONE_PATH);
		},
	);

	catalogTest("browser back/forward navigation preserves saved tree state", async ({ sharedPage }) => {
		await toggle(sharedPage, "Must Stay Closed").click();
		await expect(navItem(sharedPage, "Child One")).not.toBeVisible();

		await navItem(sharedPage, "For Testing").click();
		await sharedPage.waitForURL(/for-testing/);
		await expect(navItem(sharedPage, "Child One")).not.toBeVisible();

		await sharedPage.goBack();
		await expect(navItem(sharedPage, "Child One")).not.toBeVisible();

		await sharedPage.goForward();
		await expect(navItem(sharedPage, "Child One")).not.toBeVisible();
	});

	catalogTest("explicit collapse overrides keep roots collapsed on load", async ({ catalogPage, sharedPage }) => {
		await sharedPage.evaluate(
			({ msc, ft }) => {
				localStorage.setItem(
					"nav-tree-state",
					JSON.stringify({
						state: { catalogs: { "multi-root": { [msc]: false, [ft]: false } } },
						version: 1,
					}),
				);
			},
			{ msc: MUST_STAY_CLOSED_PATH, ft: FOR_TESTING_PATH },
		);

		await catalogPage.goto("/multi-root");

		await expect(navItem(sharedPage, "Must Stay Closed")).toBeVisible();
		await expect(navItem(sharedPage, "For Testing")).toBeVisible();
		await expect(navItem(sharedPage, "Child One")).not.toBeVisible();
		await expect(navItem(sharedPage, "For Testing Leaf")).not.toBeVisible();
	});

	catalogTest(
		"legacy v0 saved state is discarded on load (defaults apply, old collapse forgotten)",
		async ({ catalogPage, sharedPage }) => {
			await sharedPage.evaluate(() => {
				localStorage.setItem(
					"nav-tree-state",
					JSON.stringify({ state: { catalogs: { "multi-root": [] } }, version: 0 }),
				);
			});

			await catalogPage.goto("/multi-root");

			await expect(navItem(sharedPage, "Child One")).toBeVisible();
			await expect(navItem(sharedPage, "Child Two")).toBeVisible();

			const raw = await sharedPage.evaluate(() => window.localStorage.getItem("nav-tree-state"));
			expect(raw).not.toContain('"multi-root":[');
		},
	);

	catalogTest(
		"first visit (no saved state) defaults to root-categories-open",
		async ({ catalogPage, sharedPage }) => {
			await sharedPage.evaluate(() => localStorage.removeItem("nav-tree-state"));
			await catalogPage.goto("/multi-root");

			await expect(navItem(sharedPage, "Child One")).toBeVisible();
			await expect(navItem(sharedPage, "Child Two")).toBeVisible();
		},
	);

	catalogTest(
		"deep nesting: expanding child + grand-child persists across reload",
		async ({ catalogPage, sharedPage }) => {
			await toggle(sharedPage, "Child One").click();
			await expect(navItem(sharedPage, "Grand Child One")).toBeVisible();
			await expect.poll(() => catalogPage.getNavTreeState("multi-root")).toContain(CHILD_ONE_PATH);

			await sharedPage.reload();

			await expect(navItem(sharedPage, "Grand Child One")).toBeVisible();
		},
	);

	catalogTest("rapid toggle of the same root settles in the final state", async ({ catalogPage, sharedPage }) => {
		await toggle(sharedPage, "Must Stay Closed").click();
		await toggle(sharedPage, "Must Stay Closed").click();
		await toggle(sharedPage, "Must Stay Closed").click();

		await expect(navItem(sharedPage, "Child One")).not.toBeVisible();
		await expect.poll(() => catalogPage.getNavTreeState("multi-root")).not.toContain(MUST_STAY_CLOSED_PATH);

		await sharedPage.reload();
		await expect(navItem(sharedPage, "Child One")).not.toBeVisible();
	});
});
