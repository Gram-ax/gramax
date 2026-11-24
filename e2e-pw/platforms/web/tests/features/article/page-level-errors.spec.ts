import { expect } from "@playwright/test";
import { catalogTest } from "@web/fixtures/catalog.fixture";

catalogTest.use({
	files: {
		guides: {
			"doc-root.yml": "title: Guides\n",
			"_index.md": "---\ntitle: Guides\n---\n\ncatalog root body\n",
			"intro.md": "---\ntitle: Intro\n---\n\nintro body\n",
			"secret.md": "---\ntitle: Secret\nhidden: true\n---\n\nsecret body\n",
		},
	},
});

// A path with no article behind it: the page is about the failure and nothing else.
catalogTest.describe("A path that leads to no article", () => {
	catalogTest("says the article is not there and quotes the path back", async ({ catalogPage }) => {
		await catalogPage.goto("/-/-/-/-/guides/no-such-article");
		await catalogPage.waitForLoad();

		const page = catalogPage.raw;
		await expect(page.getByText("Article not found")).toBeVisible();
		await expect(page.getByText("There is nothing at")).toBeVisible();
		// The path is set apart, so the reader can tell it from the words around it.
		await expect(
			page.getByTestId("page-error-value").filter({ hasText: /^guides\/no-such-article$/ }),
		).toBeVisible();
	});

	catalogTest("names the catalog, so a wrong catalog is not read as a wrong article", async ({ catalogPage }) => {
		await catalogPage.goto("/-/-/-/-/guides/no-such-article");
		await catalogPage.waitForLoad();

		await expect(catalogPage.raw.getByText("in the “Guides” catalog")).toBeVisible();
	});

	catalogTest("offers the way back into the catalog, and takes it", async ({ catalogPage }) => {
		await catalogPage.goto("/-/-/-/-/guides/no-such-article");
		await catalogPage.waitForLoad();

		await catalogPage.raw.getByRole("button", { name: "Go to catalog home" }).click();
		await catalogPage.waitForLoad();

		// Which article the catalog opens on is its own business, so only the landing is asserted.
		await expect(catalogPage.raw).toHaveURL(/\/-\/-\/-\/-\/guides$/);
		await expect(catalogPage.raw.getByText("Article not found")).toBeHidden();
	});

	catalogTest("has nothing to type into", async ({ catalogPage }) => {
		await catalogPage.goto("/-/-/-/-/guides/no-such-article");
		await catalogPage.waitForLoad();

		// Not an empty article — there is no editor at all.
		await expect(catalogPage.raw.locator(".ProseMirror")).toHaveCount(0);
	});
});

// A hidden article is answered as one that was never written; telling them apart would admit it
// exists. The path is the part that used to break — passed under one name, read under another.
catalogTest.describe("An article hidden from the reader", () => {
	catalogTest("is answered as if it were not there, with its path quoted back", async ({ catalogPage }) => {
		await catalogPage.goto("/-/-/-/-/guides/secret");
		await catalogPage.waitForLoad();

		const page = catalogPage.raw;
		await expect(page.getByText("Article not found")).toBeVisible();
		await expect(page.getByTestId("page-error-value").filter({ hasText: /^guides\/secret$/ })).toBeVisible();
		// Nothing on the page admits the article was written, let alone what is in it.
		await expect(page.getByText("secret body")).toBeHidden();
	});
});

// The first segment names no catalog, so the reader is sent to the list.
catalogTest.describe("A path that leads to no catalog", () => {
	catalogTest("says the catalog is not there and quotes the path back", async ({ catalogPage }) => {
		await catalogPage.goto("/-/-/-/-/no-such-catalog/intro");
		await catalogPage.waitForLoad();

		const page = catalogPage.raw;
		await expect(page.getByText("Catalog not found")).toBeVisible();
		await expect(page.getByTestId("page-error-value").filter({ hasText: /^no-such-catalog$/ })).toBeVisible();
	});

	catalogTest("offers the list of catalogs, and takes it", async ({ catalogPage }) => {
		await catalogPage.goto("/-/-/-/-/no-such-catalog/intro");
		await catalogPage.waitForLoad();

		await catalogPage.raw.getByRole("button", { name: "Go to catalog list" }).click();
		await catalogPage.waitForLoad();

		await catalogPage.assertUrl("/");
	});
});
