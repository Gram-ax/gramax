import { expect } from "@playwright/test";
import { catalogTest } from "@web/fixtures/catalog.fixture";

catalogTest.use({
	startUrl: "/gantt-empty/plan",
	files: {
		"gantt-empty": {
			"doc-root.yml":
				"title: Gantt Empty\nproperties:\n  - id: start\n    name: Start\n    type: Date\n  - id: finish\n    name: Finish\n    type: Date\n",
			plan: {
				"_index.md":
					'---\ntitle: Plan\n---\n\n<view defs="hierarchy=none" select="start,finish" display="Gantt"/>\n',
				"later.md": "---\ntitle: Later\n---\n\nLater\n",
			},
		},
	},
});

catalogTest("a plan with no dates yet shows a scale to drop its first article onto", async ({ sharedPage }) => {
	const view = sharedPage.getByTestId("article-editor");
	const scale = view.getByRole("img").first();
	await expect(scale).toBeVisible();
	const box = (await scale.boundingBox())!;

	await view.getByRole("link", { name: "Later" }).dragTo(scale, {
		targetPosition: { x: box.width * 0.6, y: box.height / 2 },
	});

	await expect(view.getByText(/^\d+\/\d+ – \d+\/\d+$/)).toBeVisible();
	await expect(view.getByText("No dates:")).toBeHidden();
});
