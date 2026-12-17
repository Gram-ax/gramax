import { expect } from "@playwright/test";
import { enterpriseTest as test } from "../../fixtures/enterprise.fixture";
import { isResourceConfigRequest, openCatalog, openShare } from "./share";

test.use({ role: "reader" });

test.describe("Sharing a GES catalog by its reader", () => {
	test("offers the link without the catalog's access and never asks GES for it", async ({ sharedPage }) => {
		const accessRequests: string[] = [];
		sharedPage.on("request", (request) => {
			if (isResourceConfigRequest(request.url())) accessRequests.push(request.url());
		});

		await openCatalog(sharedPage, "reader");
		const popover = await openShare(sharedPage);

		await expect(
			popover.getByText("Copy the catalog or article link to send it to your colleagues."),
		).toBeVisible();
		await expect(popover.getByText("Catalog in the Gramax knowledge base")).toBeVisible();
		await expect(popover.getByRole("button", { name: "Copy link" })).toBeVisible();
		await expect(popover.getByPlaceholder("Group, user or email")).toHaveCount(0);
		await expect(popover.getByText(/^Users with access/)).toHaveCount(0);
		expect(accessRequests, "the reader's popover asks GES for no access settings").toEqual([]);
	});

	test("downloads the catalog as a ZIP archive", async ({ sharedPage }) => {
		await openCatalog(sharedPage, "reader");
		const popover = await openShare(sharedPage);
		await popover.getByRole("radio", { name: "Export", exact: true }).click();
		await popover.getByRole("tab", { name: "Catalog", exact: true }).click();
		await popover.getByRole("radio", { name: "ZIP archive", exact: true }).click();

		const zip = sharedPage.waitForEvent("download");
		await popover.getByRole("button", { name: "Download archive" }).click();
		expect((await zip).suggestedFilename(), "the catalog downloads as a ZIP archive").toMatch(/\.zip$/);
	});
});
