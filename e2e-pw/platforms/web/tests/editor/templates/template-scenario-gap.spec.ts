import { expect } from "@playwright/test";
import { catalogTest } from "@web/fixtures/catalog.fixture";

catalogTest.use({
	startUrl: "/scenario-gap/article",
	files: {
		"scenario-gap": {
			".doc-root.yaml": "title: Scenario gap\nproperties:\n  - id: body\n    name: Body\n    type: BlockMd\n",
			".gramax": {
				templates: { "card.md": "---\ntitle: Card\n---\n\n[block-property:body]\n\n[/block-property]\n" },
			},
			"article.md":
				'---\ntitle: Article\ntemplate: card\nproperties:\n  - id: body\n    value:\n      - |-\n        <scenario title="Scenario">\n          <step id="last" title="Last step">\n            Step description text\n          </step>\n        </scenario>\n---\n',
		},
	},
});

catalogTest("a click below a scenario inserts text after it inside the template block", async ({ sharedPage }) => {
	const step = sharedPage.getByRole("group", { name: "Step description", exact: true });
	await expect(step).toHaveText("Step description text");
	await step.getByRole("paragraph").click();

	const block = sharedPage.getByTestId("block-property");
	const gap = await block.evaluate((element) => {
		const bounds = element.parentElement!.getBoundingClientRect();
		return { x: bounds.left + bounds.width / 4, y: bounds.bottom - 5 };
	});
	await sharedPage.mouse.click(gap.x, gap.y);
	await sharedPage.keyboard.type("Text below scenario");

	await expect(step).toHaveText("Step description text");
	await expect(block.getByRole("paragraph").last()).toHaveText("Text below scenario");
	await expect(block.getByRole("paragraph")).toHaveCount(2);
});
