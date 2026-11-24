import { expect, type Locator } from "@playwright/test";
import { catalogTest } from "@web/fixtures/catalog.fixture";

const T2 = "2026-05-20T08:30:00Z";

catalogTest.use({
	files: {
		alias: {
			"doc-root.yml": "title: Alias\n",
			"target.md": `---
title: Target
aliases:
  - old-manual
  - { path: old-auto, moved: "${T2}" }
---

target body
`,
			sec: {
				"_index.md": `---
title: Sec
aliases:
  - old-sec
---

sec body
`,
				"inside.md": `---
title: Inside
---

inside body
`,
			},
			"plain.md": `---
title: Plain
---

plain body
`,
		},
	},
	startUrl: "/-/-/-/-/alias/target",
});

const openArticleSettings = async (
	catalogPage: import("@web/pom/catalog.page").default,
	title: string,
	tab?: "General" | "Aliases",
) => {
	await catalogPage.openArticleProps(title);
	const dialog = catalogPage.modal;
	await expect(dialog.getByText("Article settings")).toBeVisible();
	if (tab) await openSettingsTab(dialog, tab);
	return dialog;
};

const openSettingsTab = (dialog: Locator, tab: "General" | "Aliases") =>
	dialog.getByRole("button", { name: tab, exact: true }).click();

const aliasesInput = (dialog: Locator) => dialog.getByPlaceholder("e.g. guide/install");

const urlInput = (dialog: Locator) => dialog.getByRole("textbox", { name: "Article-url", exact: true });

/**
 * Saves the form and waits for it to close.
 *
 * The dialog closes only once the write has answered, and the write is where the alias is
 * recorded: the rename moves the file first and the alias reaches the frontmatter after it
 * (`Item.updateProps`). A case that navigates straight after the click can land in that gap and
 * meet the article at its new address with the old one a 404 — which is the failure, not the
 * subject, of every case here.
 */
const saveArticleSettings = async (dialog: Locator) => {
	await dialog.getByRole("button", { name: "Save" }).click();
	await expect(dialog.getByText("Article settings")).toBeHidden();
};

catalogTest.describe("Alias redirects: resolve", () => {
	catalogTest(
		"an old path opens the article its alias leads to, a path without one stays a 404",
		async ({ catalogPage }) => {
			for (const { name, path, text } of [
				{
					name: "manual alias opens the moved article",
					path: "/-/-/-/-/alias/old-manual",
					text: "target body",
				},
				{
					name: "auto alias ({ path, moved }) opens the moved article",
					path: "/-/-/-/-/alias/old-auto",
					text: "target body",
				},
				{
					name: "section alias works as a prefix for its content",
					path: "/-/-/-/-/alias/old-sec/inside",
					text: "inside body",
				},
				{
					name: "section alias works as an exact hit for the section page",
					path: "/-/-/-/-/alias/old-sec",
					text: "sec body",
				},
				{
					name: "path without an alias stays a 404",
					path: "/-/-/-/-/alias/no-such-path",
					text: "Article not found",
				},
			])
				await catalogTest.step(name, async () => {
					await catalogPage.goto(path);
					await expect.soft(catalogPage.raw.getByText(text)).toBeVisible();
				});
		},
	);
});

catalogTest.describe("Alias redirects: article settings", () => {
	catalogTest("slug rename writes an alias and the old path keeps working", async ({ catalogPage }) => {
		const dialog = await openArticleSettings(catalogPage, "Plain");
		await catalogTest.step("rename the article slug", async () => {
			await urlInput(dialog).fill("plain-renamed");
			await saveArticleSettings(dialog);
		});

		await catalogTest.step("old path resolves to the renamed article", async () => {
			await catalogPage.goto("/-/-/-/-/alias/plain");
			await expect(catalogPage.raw.getByText("plain body")).toBeVisible();
		});

		await catalogTest.step("the recorded alias is visible in article settings", async () => {
			const reopened = await openArticleSettings(catalogPage, "Plain", "Aliases");
			await expect(reopened.getByText("plain", { exact: true })).toBeVisible();
		});
	});

	catalogTest("manually added alias starts resolving", async ({ catalogPage }) => {
		const dialog = await openArticleSettings(catalogPage, "Plain", "Aliases");
		await aliasesInput(dialog).fill("hand-made");
		await aliasesInput(dialog).press("Enter");
		await saveArticleSettings(dialog);

		await catalogPage.goto("/-/-/-/-/alias/hand-made");
		await expect(catalogPage.raw.getByText("plain body")).toBeVisible();
	});

	catalogTest("removing the last alias stops it from resolving", async ({ catalogPage }) => {
		// regression: react-hook-form treats onChange(undefined) as a reset to
		// defaultValues, which used to resurrect the last removed tag on save
		const dialog = await openArticleSettings(catalogPage, "Target", "Aliases");
		await catalogTest.step("remove both alias tags, the last one included", async () => {
			const removeTag = dialog.getByLabel("Delete");
			await removeTag.first().click();
			await removeTag.first().click();
			await expect(dialog.getByText("old-manual", { exact: true })).toBeHidden();
		});
		await saveArticleSettings(dialog);

		await catalogPage.goto("/-/-/-/-/alias/old-manual");
		await expect(catalogPage.raw.getByText("Article not found")).toBeVisible();
	});

	catalogTest("auto alias is marked with an icon and a tooltip", async ({ catalogPage }) => {
		// only the { path, moved } entry gets the pencil-sparkles marker
		const dialog = await openArticleSettings(catalogPage, "Target", "Aliases");
		const autoTooltip = "Added automatically when moving or renaming the article or category";
		const autoMark = dialog.getByLabel(autoTooltip);
		await expect(autoMark).toHaveCount(1);
		await autoMark.hover();
		await expect(catalogPage.raw.getByRole("tooltip").getByText(autoTooltip)).toBeVisible();
	});

	catalogTest("clear-automatic button drops auto aliases and keeps manual ones", async ({ catalogPage }) => {
		// Target has old-manual (manual) and old-auto ({ path, moved }); the button
		// next to the field title must drop only the auto entry
		const dialog = await openArticleSettings(catalogPage, "Target", "Aliases");
		await dialog.getByRole("button", { name: "Clear automatically added paths" }).click();
		await expect(dialog.getByText("old-auto", { exact: true })).toBeHidden();
		await expect(dialog.getByText("old-manual", { exact: true })).toBeVisible();
		await saveArticleSettings(dialog);

		await catalogPage.goto("/-/-/-/-/alias/old-auto");
		await expect(catalogPage.raw.getByText("Article not found")).toBeVisible();

		await catalogPage.goto("/-/-/-/-/alias/old-manual");
		await expect(catalogPage.raw.getByText("target body")).toBeVisible();
	});

	catalogTest("alias with invalid characters blocks saving", async ({ catalogPage }) => {
		const dialog = await openArticleSettings(catalogPage, "Plain", "Aliases");
		await aliasesInput(dialog).fill("bad path!");
		await aliasesInput(dialog).press("Enter");
		await dialog.getByRole("button", { name: "Save" }).click();
		// validation rejects the submit — the dialog stays open and names the offending path
		await expect(dialog.getByText("Article settings")).toBeVisible();
		await expect(dialog.getByText("bad path!", { exact: true })).toBeVisible();
		await expect(dialog.getByText(/^bad path! — /)).toBeVisible();
	});
});
