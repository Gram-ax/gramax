import { expect } from "@playwright/test";
import { md } from "@utils/utils";
import { editorTest } from "@web/fixtures/editor.fixture";

const fragmentTest = editorTest.extend({
	files: {
		editor: {
			"untitled.md": "",
			"doc-root.yml": md`syntax: xml`,
			".gramax": {
				fragments: {
					"present.md": md`
						---
						title: Present
						---

						Text of the present fragment
					`,
				},
			},
		},
	},
});

fragmentTest.use({ firstEnter: false });

fragmentTest.describe("Fragment that cannot be shown", () => {
	fragmentTest.use({ initMd: '<fragment id="present"/>\n\n<fragment id="nope"/>' });

	fragmentTest(
		"names every place a missing fragment was looked for and its path in the catalog",
		async ({ editor: _, sharedPage }) => {
			await expect(sharedPage.getByText("Text of the present fragment")).toBeVisible();
			await expect(
				sharedPage.getByText(
					"Fragment nope was found neither in the catalog nor in the shared materials. " +
						"Path in the catalog: .gramax/fragments/nope.md",
					{ exact: true },
				),
			).toBeVisible();
		},
	);
});

fragmentTest.describe("Workspace fragment in a space without workspace tools", () => {
	const scopeFragment = '<fragment id="qqqq" type="workspace" branch="master" foo="1"/>';
	// The formatter closes every self-closing tag with " />".
	const savedFragment = '<fragment id="qqqq" type="workspace" branch="master" foo="1" />';
	fragmentTest.use({ initMd: `Before(*)\n\n${scopeFragment}` });

	fragmentTest(
		"names the workspace tools and keeps its markup when the article is saved",
		async ({ editor, sharedPage }) => {
			await expect(
				sharedPage.getByText("Fragment qqqq was found neither in the catalog nor in the shared materials", {
					exact: true,
				}),
			).toBeVisible();

			await editor.type(" edited");

			await editor.assertMarkdownContains("Before edited");
			await editor.assertMarkdownContains(savedFragment);
		},
	);
});
