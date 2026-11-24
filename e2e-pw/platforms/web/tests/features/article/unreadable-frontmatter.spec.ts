import { expect } from "@playwright/test";
import { evaluateOnApp } from "@utils/app";
import { catalogTest } from "@web/fixtures/catalog.fixture";

// Frontmatter that is not valid YAML — an unquoted value with a colon, the way a hand edit writes it.

const BROKEN = "---\ntitle: Расширение комментариев: области и формат\norder: 2\n---\n\nbroken body\n";
// The repaired file: frontmatter is re-serialized on the way in, and the file ends with one line break like any saved file.
const FIXED_TITLE = 'title: "Расширение комментариев: области и формат"';
const REPAIRED = `---\n${FIXED_TITLE}\norder: 2\n---\n\nbroken body\n`;

catalogTest.use({
	startUrl: "/broken-catalog/good",
	files: {
		"broken-catalog": {
			"doc-root.yml": "title: Broken Catalog\n",
			"good.md": "---\ntitle: Good Article\norder: 1\n---\n\ngood body\n",
			"broken.md": BROKEN,
		},
	},
});

const readBrokenFile = (page: Parameters<typeof evaluateOnApp>[0]): Promise<string> =>
	evaluateOnApp(
		page,
		async () => {
			const { wm } = await window.app!;
			const fp = wm.current().getFileProvider();
			return await fp.read(window.debug.intoPath("broken-catalog/broken.md"));
		},
		undefined,
	);

catalogTest(
	"the article with unreadable frontmatter opens as an error, not as an empty article",
	async ({ catalogPage, sharedPage }) => {
		await catalogPage.goto("/broken-catalog/broken");
		await catalogPage.waitForLoad();

		// The failure is the page — not a notice above an article that has nothing to show anyway.
		await expect(sharedPage.getByText("This article's properties could not be read")).toBeVisible();
		// Said in the product's own words — no YAML, no frontmatter, no parser vocabulary.
		await expect(sharedPage.getByText("title and its place in the list")).toBeVisible();
		// The first question in front of an error: are my changes still there.
		await expect(sharedPage.getByText("the file is unchanged")).toBeVisible();

		// The parser's own words are folded away; the message above never borrows them.
		const details = sharedPage.getByRole("button", { name: "Technical Details" });
		await expect(details).toBeVisible();
		await details.click();

		// The file around the failure, numbered as the file numbers it, with the offending line in it.
		// biome-ignore lint/plugin: the source listing is a bare pre with no role to select by
		const source = sharedPage.locator("pre");
		await expect(source).toBeVisible();
		await expect(source).toContainText("title: Расширение комментариев");
		await expect(source).toContainText("order: 2");

		// The sentence only: the parser's ASCII listing would repeat the block above.
		const reason = sharedPage.getByText("bad indentation of a mapping entry");
		await expect(reason).toContainText("(2:31)");
		await expect(reason).not.toContainText("^");
	},
);

catalogTest("the file survives a visit to the article", async ({ catalogPage, sharedPage }) => {
	await catalogPage.goto("/broken-catalog/broken");
	await catalogPage.waitForLoad();

	// Leaving the article is what used to write the empty in-memory state back over the file.
	await catalogPage.goto("/broken-catalog/good");
	await catalogPage.waitForLoad();
	expect((await catalogPage.currentArticleContent()).md).toContain("good body");

	expect(await readBrokenFile(sharedPage)).toBe(BROKEN);
});

catalogTest(
	"a broken article leaves the rest of the catalog working and cannot be edited itself",
	async ({ catalogPage }) => {
		await catalogPage.waitForLoad();

		await catalogTest.step("a broken neighbour does not break the rest of the catalog", async () => {
			expect.soft((await catalogPage.currentArticleContent()).md).toContain("good body");
			await expect.soft(catalogPage.navItem("Good Article")).toBeVisible();
		});

		await catalogTest.step("the article cannot be edited while its frontmatter is unreadable", async () => {
			// The row carries the slug, not a title — the frontmatter that would have held one never parsed.
			await expect(catalogPage.navItem("broken")).toBeVisible();

			const actions = await catalogPage.getArticleActions("broken");
			await actions.open();
			const titles = (await actions.getItems()).map((item) => item.title);
			expect.soft(titles).not.toContain("Configure");
		});
	},
);

// For an article whose properties never parsed, the markup view holds the whole file — the only
// place they can be fixed.
catalogTest("the file can be repaired from the source text", async ({ catalogPage, sharedPage }) => {
	await catalogPage.goto("/broken-catalog/broken");
	await catalogPage.waitForLoad();
	await sharedPage.getByRole("button", { name: "Open the markup" }).click();
	await catalogPage.waitForLoad();

	const editor = sharedPage.getByRole("code");
	await expect(editor).toBeVisible();
	// The properties are on screen — normally this view holds the body alone, so the page says why.
	await expect(editor.getByText("Расширение комментариев")).toBeVisible();
	await expect(sharedPage.getByText("The whole file is shown")).toBeVisible();

	// Monaco keeps its input in a hidden textarea under the visible lines: `ControlOrMeta+A` never
	// reaches it, End/Shift+Home does.
	await editor.getByText("Расширение", { exact: false }).click();
	await sharedPage.keyboard.press("End");
	await sharedPage.keyboard.press("Shift+Home");
	await sharedPage.keyboard.type(FIXED_TITLE);

	// A raw edit is written on demand: half-typed properties must never reach the file.
	expect(await readBrokenFile(sharedPage)).toBe(BROKEN);
	await sharedPage.getByRole("button", { name: "Save the file" }).click();

	await expect(sharedPage.getByText("The properties are readable")).toBeVisible();

	// `order` included: the props form knows only some of these keys.
	expect(await readBrokenFile(sharedPage)).toBe(REPAIRED);

	await sharedPage.getByRole("button", { name: "Open the article" }).click();
	await catalogPage.waitForLoad();
	await expect(catalogPage.navItem("Расширение комментариев: области и формат")).toBeVisible();
	expect((await catalogPage.currentArticleContent()).md).toContain("broken body");
});

// A repair that repairs nothing must say so, or the reader guesses which attempt landed.
catalogTest("a save that leaves the properties unreadable says so", async ({ catalogPage, sharedPage }) => {
	await catalogPage.goto("/broken-catalog/broken?mode=markdown");
	await catalogPage.waitForLoad();

	const editor = sharedPage.getByRole("code");
	await expect(editor).toBeVisible();

	// Still an unquoted value with a colon in it — a different one.
	await editor.getByText("Расширение", { exact: false }).click();
	await sharedPage.keyboard.press("End");
	await sharedPage.keyboard.press("Shift+Home");
	await sharedPage.keyboard.type("title: still: broken");
	await sharedPage.getByRole("button", { name: "Save the file" }).click();

	await expect(sharedPage.getByText("The file was not saved")).toBeVisible();
	// The parser's own words, the only thing on screen that says where.
	// biome-ignore lint/plugin: the parser's listing is a bare pre with no role to select by
	await expect(sharedPage.locator("pre")).toContainText("title: still: broken");
	expect(await readBrokenFile(sharedPage)).toBe(BROKEN);
});
