import { expect } from "@playwright/test";
import { enterpriseTest as test } from "../../fixtures/enterprise.fixture";
import { expectShareStatus, isResourceConfigRequest, openCatalog, openShare } from "./share";

test.use({ role: "editor" });

test.describe("Sharing a GES catalog by its editor", () => {
	test("shows the catalog's access read-only and gets no editor seats from GES", async ({ sharedPage }) => {
		const accessResponse = sharedPage.waitForResponse((response) => isResourceConfigRequest(response.url()));

		await openCatalog(sharedPage, "editor");
		const config = await (await accessResponse).json();
		expect(config, "GES gives the catalog's access").toHaveProperty("access");
		expect(config, "GES keeps the editor seats from a catalog editor").not.toHaveProperty("editors");
		expect(config, "GES keeps the administrators from a catalog editor").not.toHaveProperty("administrators");

		await expectShareStatus(sharedPage, "Access closed");
		const popover = await openShare(sharedPage);

		await expect(popover.getByRole("button", { name: /^Users with access/ })).toContainText("1");
		await expect(popover.getByText("editor@test.com", { exact: true })).toBeVisible();
		// The stand gives this catalog no groups and no external readers: their sections are left out.
		await expect(popover.getByText(/^Groups with access/)).toHaveCount(0);
		await expect(popover.getByText(/^External readers with access/)).toHaveCount(0);
		await expect(popover.getByPlaceholder("Group, user or email")).toHaveCount(0);
		await expect(popover.getByRole("combobox")).toHaveCount(0);
		await expect(popover.getByRole("button", { name: /^(?:Send invitations?|Save)$/ })).toHaveCount(0);
	});
});
