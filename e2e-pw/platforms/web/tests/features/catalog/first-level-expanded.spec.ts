import { expect } from "@playwright/test";
import { navItem } from "@utils/catalogTree";
import { catalogTest } from "@web/fixtures/catalog.fixture";

// A first-level section opens by default in the left navigation; `expanded: false` in its
// frontmatter is how it opts out. The form asks the opposite question — whether to collapse — and
// the switch is offered on first-level sections only: nothing deeper, and no article.

const COLLAPSE_SWITCH = "Collapse the section by default";

catalogTest.use({
	startUrl: "/expanded-catalog/start",
	files: {
		"expanded-catalog": {
			"doc-root.yml": "title: Expanded Catalog\n",
			"start.md": "---\ntitle: Start\n---\n\nstub",
			"open-section": {
				"_index.md": "---\ntitle: Open Section\n---\n\nstub",
				"open-child.md": "---\ntitle: Open Child\n---\n\nstub",
				// carries the key the navigation ignores at this depth — saving its props must not eat it
				"nested-section": {
					"_index.md": "---\ntitle: Nested Section\nexpanded: false\n---\n\nstub",
					"nested-child.md": "---\ntitle: Nested Child\n---\n\nstub",
				},
			},
			"closed-section": {
				"_index.md": "---\ntitle: Closed Section\nexpanded: false\n---\n\nstub",
				"closed-child.md": "---\ntitle: Closed Child\n---\n\nstub",
			},
		},
	},
});

catalogTest.describe("First-level section expansion", () => {
	catalogTest(
		"the tree opens every first-level section but those with expanded: false, and only they are offered the switch",
		async ({ catalogPage, sharedPage }) => {
			const assertNoSwitch = async (title: string) => {
				await catalogPage.openArticleProps(title);
				// The form is fully rendered — the switch is missing, not late.
				await expect(catalogPage.modal.getByRole("textbox", { name: "Article-url" })).toBeVisible();
				await expect.soft(catalogPage.modal.getByRole("switch", { name: COLLAPSE_SWITCH })).toBeHidden();
				await sharedPage.keyboard.press("Escape");
				await expect(catalogPage.modal).toBeHidden();
			};

			await catalogTest.step(
				"a section with expanded: false starts collapsed, its sibling does not",
				async () => {
					await expect.soft(navItem(sharedPage, "Open Section")).toBeVisible();
					await expect.soft(navItem(sharedPage, "Open Child")).toBeVisible();

					await expect.soft(navItem(sharedPage, "Closed Section")).toBeVisible();
					await expect.soft(navItem(sharedPage, "Closed Child")).toBeHidden();
				},
			);

			await catalogTest.step("a nested section is not offered the switch", () =>
				assertNoSwitch("Nested Section"),
			);

			await catalogTest.step("an article is not offered the switch", () => assertNoSwitch("Start"));

			await catalogTest.step("a collapsed section opens around the article the reader is on", async () => {
				await catalogPage.goto("/expanded-catalog/closed-section/closed-child");

				await expect.soft(navItem(sharedPage, "Closed Child")).toBeVisible();
			});
		},
	);

	catalogTest("turning the switch on collapses the section right away", async ({ catalogPage, sharedPage }) => {
		await catalogPage.openArticleProps("Open Section");
		const toggle = catalogPage.modal.getByRole("switch", { name: COLLAPSE_SWITCH });
		await expect(toggle).not.toBeChecked();

		await toggle.click();
		await catalogPage.modal.getByRole("button", { name: "Save" }).click();
		await expect(catalogPage.modal).toBeHidden();

		// The author sees their own switch take effect — no reload in between.
		await expect(navItem(sharedPage, "Open Child")).toBeHidden();

		await sharedPage.reload();
		await expect(navItem(sharedPage, "Open Section")).toBeVisible();
		await expect(navItem(sharedPage, "Open Child")).toBeHidden();

		// The prop survived the round trip through the file: the reload re-read the catalog from disk.
		await catalogPage.goto("/expanded-catalog/open-section");
		expect(await catalogPage.currentArticleProps()).toMatchObject({ expanded: false });
	});

	catalogTest(
		"turning the switch off expands the section right away and drops the prop",
		async ({ catalogPage, sharedPage }) => {
			await catalogPage.openArticleProps("Closed Section");
			const toggle = catalogPage.modal.getByRole("switch", { name: COLLAPSE_SWITCH });
			await expect(toggle).toBeChecked();

			await toggle.click();
			await catalogPage.modal.getByRole("button", { name: "Save" }).click();
			await expect(catalogPage.modal).toBeHidden();

			await expect(navItem(sharedPage, "Closed Child")).toBeVisible();

			await sharedPage.reload();
			await expect(navItem(sharedPage, "Closed Child")).toBeVisible();

			// Expanded is the default, so it is written as the absence of the key, not as `expanded: true`.
			await catalogPage.goto("/expanded-catalog/closed-section");
			expect((await catalogPage.currentArticleProps()).expanded).toBeUndefined();
		},
	);

	catalogTest("saving a nested section keeps the expanded key it carries", async ({ catalogPage, sharedPage }) => {
		await catalogPage.openArticleProps("Nested Section");
		await catalogPage.modal.getByRole("textbox", { name: "Title", exact: true }).fill("Nested Renamed");
		await catalogPage.modal.getByRole("button", { name: "Save" }).click();
		await expect(catalogPage.modal).toBeHidden();

		await sharedPage.reload();
		await catalogPage.goto("/expanded-catalog/open-section/nested-section");
		expect(await catalogPage.currentArticleProps()).toMatchObject({ expanded: false });
	});
});
