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
	catalogTest(
		"says the article is not there in its catalog, has nothing to type into, and offers the way back",
		async ({ catalogPage }) => {
			await catalogPage.goto("/-/-/-/-/guides/no-such-article");
			await catalogPage.waitForLoad();
			const page = catalogPage.raw;

			await catalogTest.step("says the article is not there and quotes the path back", async () => {
				await expect(page.getByText("Article not found")).toBeVisible();
				await expect.soft(page.getByText("There is nothing at")).toBeVisible();
				// The path is set as code, so the reader can tell it from the words around it.
				await expect
					.soft(page.getByRole("code").filter({ hasText: /^guides\/no-such-article$/ }))
					.toBeVisible();
			});

			await catalogTest.step("names the catalog, so a wrong catalog is not read as a wrong article", async () => {
				await expect.soft(page.getByText("in the “Guides” catalog")).toBeVisible();
			});

			await catalogTest.step("has nothing to type into", async () => {
				// Not an empty article — there is no editor at all.
				await expect
					.soft(page.getByRole("textbox", { name: "Main content area, start typing to enter text." }))
					.toHaveCount(0);
			});

			await catalogTest.step("offers the way back into the catalog, and takes it", async () => {
				await page.getByRole("button", { name: "Go to catalog home" }).click();
				await catalogPage.waitForLoad();

				// Which article the catalog opens on is its own business, so only the landing is asserted.
				await expect(page).toHaveURL(/\/-\/-\/-\/-\/guides$/);
				await expect(page.getByText("Article not found")).toBeHidden();
			});
		},
	);
});

// A hidden article is answered as one that was never written; telling them apart would admit it
// exists. The path is the part that used to break — passed under one name, read under another.
catalogTest.describe("An article hidden from the reader", () => {
	catalogTest("is answered as if it were not there, with its path quoted back", async ({ catalogPage }) => {
		await catalogPage.goto("/-/-/-/-/guides/secret");
		await catalogPage.waitForLoad();

		const page = catalogPage.raw;
		await expect(page.getByText("Article not found")).toBeVisible();
		await expect(page.getByRole("code").filter({ hasText: /^guides\/secret$/ })).toBeVisible();
		// Nothing on the page admits the article was written, let alone what is in it.
		await expect(page.getByText("secret body")).toBeHidden();
	});
});

// The first segment names no catalog, so the reader is sent to the list.
catalogTest.describe("A path that leads to no catalog", () => {
	catalogTest(
		"says the catalog is not there, offers nothing that needs one, and offers the list of catalogs",
		async ({ catalogPage }) => {
			const page = catalogPage.raw;
			// With no catalog behind the path there are no catalog props; reading them unguarded blanks the page.
			const uncaught: string[] = [];
			page.on("pageerror", (error) => uncaught.push(error.message));

			await catalogPage.goto("/-/-/-/-/no-such-catalog/intro");
			await catalogPage.waitForLoad();

			await catalogTest.step("says the catalog is not there and quotes the path back", async () => {
				await expect(page.getByRole("heading", { name: "Catalog not found" })).toBeVisible();
				await expect.soft(page.getByRole("code").filter({ hasText: /^no-such-catalog$/ })).toBeVisible();
				await expect.soft(page.getByText("Check the link, or pick a catalog from the list.")).toBeVisible();
				expect
					.soft(uncaught.filter((message) => message.includes("Cannot read properties of null")))
					.toEqual([]);
			});

			await catalogTest.step("offers nothing that needs a catalog, and names it by the address", async () => {
				const top = page.getByTestId("left-navigation-top");
				await expect.soft(top).toContainText("no-such-catalog");
				await expect.soft(top.getByRole("link", { name: "no-such-catalog" })).toHaveCount(0);
				await expect.soft(page.getByRole("button", { name: "Add article" })).toHaveCount(0);
				await expect.soft(page.getByTestId("catalog-search-trigger")).toHaveCount(0);
				await expect.soft(page.getByTestId("catalog-properties-section-trigger")).toHaveCount(0);
			});

			await catalogTest.step("offers the list of catalogs, and takes it", async () => {
				await page.getByRole("button", { name: "Go to catalog list" }).click();
				await catalogPage.waitForLoad();

				await catalogPage.assertUrl("/");
			});
		},
	);
});
