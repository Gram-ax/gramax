import { expect } from "@playwright/test";
import { catalogTest } from "@web/fixtures/catalog.fixture";

const LOADED_ON_DEMAND = [/mathjax/, /jszip/, /IconPicker/, /buildEmojiData/];

catalogTest.use({
	startUrl: "/start-catalog/alpha",
	files: {
		"start-catalog": {
			"doc-root.yml": "title: Start Catalog\n",
			"alpha.md": "---\ntitle: Alpha\norder: 1\n---\n\nAlpha body text.",
		},
	},
});

catalogTest.describe("App start", () => {
	catalogTest("opening an article loads no code it does not show", async ({ sharedPage }) => {
		const requested: string[] = [];
		sharedPage.on("request", (request) => requested.push(request.url()));

		await sharedPage.reload();
		await expect(sharedPage.getByText("Alpha body text.")).toBeVisible();

		expect(requested.filter((url) => LOADED_ON_DEMAND.some((chunk) => chunk.test(url)))).toEqual([]);
	});
});
