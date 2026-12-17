import { expect } from "@playwright/test";
import { catalogTest as test } from "@web/fixtures/catalog.fixture";
import type { FileTree } from "@web/utils";

test.use({
	startUrl: "/share-local/article",
	files: {
		"share-local": {
			".doc-root.yml": "title: Share local\n",
			"article.md": "---\ntitle: Article\n---\n\nText\n",
		} satisfies FileTree,
	},
});

test.describe("Sharing a catalog that is not published", () => {
	test("offers to publish it to Git storage in the form of its own", async ({ sharedPage }) => {
		const share = sharedPage.getByRole("button", { name: "Share", exact: true });
		await share.hover();
		await expect(sharedPage.getByRole("tooltip")).toContainText("Access is configured in the Git repository.");
		await sharedPage.mouse.move(0, 0);

		await share.click();
		const publishTitle = sharedPage.getByRole("heading", { name: "Publish the catalog" });
		await expect(publishTitle).toBeVisible();
		await sharedPage.getByRole("button", { name: "Publish to Git storage" }).click();

		await expect(publishTitle, "the share popover closes").toBeHidden();
		await expect(sharedPage.getByRole("dialog", { name: "Connect storage" })).toBeVisible();
	});

	test("downloads the catalog as DOCX and as a ZIP archive from the export tab", async ({ sharedPage }) => {
		await sharedPage.getByRole("button", { name: "Share", exact: true }).click();
		const popover = sharedPage.getByRole("dialog");
		await popover.getByRole("radio", { name: "Export", exact: true }).click();
		await expect(
			popover.getByText(
				"Export a catalog, section, or article to PDF, DOCX, or ZIP to print it or send it as a file.",
			),
		).toBeVisible();

		await popover.getByRole("tab", { name: "Catalog", exact: true }).click();
		await popover.getByRole("radio", { name: "Word (DOCX)" }).click();
		await expect(popover.getByText(/^The whole catalog in one file\./)).toBeVisible();
		const docx = sharedPage.waitForEvent("download");
		await popover.getByRole("button", { name: "Download DOCX" }).click();
		expect((await docx).suggestedFilename(), "the catalog downloads as a DOCX file").toMatch(/\.docx$/);

		await popover.getByRole("radio", { name: "ZIP archive" }).click();
		await expect(popover.getByText(/^Catalog source files:/)).toBeVisible();
		const zip = sharedPage.waitForEvent("download");
		await popover.getByRole("button", { name: "Download archive" }).click();
		expect((await zip).suggestedFilename(), "the catalog downloads as a ZIP archive").toMatch(/\.zip$/);
	});
});
