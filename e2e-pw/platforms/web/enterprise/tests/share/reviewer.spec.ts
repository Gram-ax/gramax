import { expect } from "@playwright/test";
import { enterpriseTest as test } from "../../fixtures/enterprise.fixture";
import { isResourceConfigRequest, openCatalog, openShare } from "./share";

test.use({ role: "reviewer" });

test.describe("Sharing a GES catalog by its reviewer", () => {
	test("offers the link as to a reader and never asks GES for the catalog's access", async ({ sharedPage }) => {
		const accessRequests: string[] = [];
		sharedPage.on("request", (request) => {
			if (isResourceConfigRequest(request.url())) accessRequests.push(request.url());
		});

		await openCatalog(sharedPage, "reviewer");
		const popover = await openShare(sharedPage);

		await expect(
			popover.getByText("Copy the catalog or article link to send it to your colleagues."),
		).toBeVisible();
		await expect(popover.getByText("Catalog in the Gramax knowledge base")).toBeVisible();
		await expect(popover.getByRole("button", { name: "Copy link" })).toBeVisible();
		await expect(popover.getByPlaceholder("Group, user or email")).toHaveCount(0);
		await expect(popover.getByText(/^Users with access/)).toHaveCount(0);
		expect(accessRequests, "the reviewer's popover asks GES for no access settings").toEqual([]);
	});
});
