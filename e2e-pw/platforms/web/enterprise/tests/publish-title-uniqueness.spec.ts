import { expect } from "@playwright/test";
import { GIT_CALL } from "@utils/budgets";
import { gotoWhenReady } from "@utils/navigation";
import { enterpriseTest as test } from "../fixtures/enterprise.fixture";
import {
	chooseGroup,
	closePublishDialog,
	dismissSharedMaterialsError,
	openPublishDialog,
	typeInto,
} from "../pom/publishDialog.pom";

test.use({ role: "editor" });
test.describe.configure({ timeout: 3 * GIT_CALL });

test.beforeEach(async ({ sharedPage }) => {
	await dismissSharedMaterialsError(sharedPage);
});

test.afterEach(async ({ sharedPage }) => {
	await closePublishDialog(sharedPage);
});

test("refuses a title already used by a catalog hidden from the editor", async ({ sharedPage: page }) => {
	await gotoWhenReady(page, "/");
	const hiddenTitle = "catalog-owner";
	await expect(page.getByRole("heading", { name: "editor", exact: true })).toBeVisible({ timeout: GIT_CALL });
	await expect(page.getByRole("heading", { name: hiddenTitle, exact: true })).toBeHidden();

	const dialog = await openPublishDialog(page);
	if (await dialog.getByRole("combobox", { name: "Group", exact: true }).isVisible()) {
		await chooseGroup(dialog, page);
	}

	const title = dialog.getByLabel("Catalog Title", { exact: true });
	const repositoryName = dialog.getByLabel("Repository name", { exact: true });
	const publish = dialog.getByRole("button", { name: "Publish", exact: true });
	const duplicateError = dialog.getByText("A catalog with this title already exists in this workspace.");
	const freeName = `e2e-title-${Date.now().toString(36)}`;

	await typeInto(repositoryName, freeName);
	await typeInto(title, freeName);
	await expect(publish).toBeEnabled({ timeout: GIT_CALL });

	await typeInto(title, hiddenTitle);
	await expect(duplicateError).toBeVisible({ timeout: GIT_CALL });
	await expect(publish).toBeDisabled();
	await expect(repositoryName).toHaveValue(freeName);

	await typeInto(title, freeName);
	await expect(publish).toBeEnabled({ timeout: GIT_CALL });
	await expect(duplicateError).toBeHidden();
});
