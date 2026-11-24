import { expect } from "@playwright/test";
import { gesCloudTest } from "../fixtures/gesCloud.fixture";
import { GesCloudPublishDialogPom } from "../pom/publishDialog.pom";

/** Latin letters and digits only, so the repository name the title gives is the title in kebab case. */
const uniqueSuffix = () => Date.now().toString(36);

gesCloudTest.describe("GES Cloud publish dialog of a local catalog", () => {
	gesCloudTest("asks for the names of a catalog without a title", async ({ member, createCatalog }) => {
		const { name } = await createCatalog();
		const publish = new GesCloudPublishDialogPom(member.page);

		await publish.open();

		await expect(publish.titleInput).toHaveValue("");
		await expect(publish.repositoryNameInput).toHaveValue(name);
		// biome-ignore lint/plugin: the catalog card has no accessible name to select by yet
		await expect(publish.dialog.locator("code")).toHaveText(name);
		await expect(publish.publishButton).toBeEnabled();
	});

	gesCloudTest("names the repository after the title", async ({ member, createCatalog }) => {
		await createCatalog();
		const publish = new GesCloudPublishDialogPom(member.page);
		const suffix = uniqueSuffix();
		await publish.open();

		await publish.titleInput.fill(`E2E Catalog ${suffix}`);

		await expect(publish.repositoryNameInput).toHaveValue(`e2e-catalog-${suffix}`);
	});

	gesCloudTest("keeps a repository name typed by hand", async ({ member, createCatalog }) => {
		await createCatalog();
		const publish = new GesCloudPublishDialogPom(member.page);
		await publish.open();

		await publish.repositoryNameInput.fill("typed-by-hand");
		await publish.titleInput.fill("A Title Of Its Own");

		await expect(publish.repositoryNameInput).toHaveValue("typed-by-hand");
	});

	gesCloudTest("does not publish without a repository name", async ({ member, createCatalog }) => {
		await createCatalog();
		const publish = new GesCloudPublishDialogPom(member.page);
		await publish.open();

		await publish.repositoryNameInput.fill("");

		await expect(publish.publishButton).toBeDisabled();
		await expect(publish.dialog.getByText("This field cannot be empty.")).toBeVisible();
	});

	gesCloudTest("closes without publishing", async ({ member, createCatalog }) => {
		await createCatalog();
		const publish = new GesCloudPublishDialogPom(member.page);
		await publish.open();

		await member.page.keyboard.press("Escape");

		await expect(publish.dialog).toBeHidden();
		await expect(publish.trigger).toHaveText("Publish catalog");
	});

	gesCloudTest("refuses the name of another local catalog", async ({ member, createCatalog }) => {
		const other = await createCatalog();
		await createCatalog();
		const publish = new GesCloudPublishDialogPom(member.page);
		await publish.open();

		await publish.repositoryNameInput.fill(other.name);
		await publish.publishButton.click();

		await expect(
			publish.dialog.getByText("This repository is already tied to another catalog in the space"),
		).toBeVisible();
		await expect(publish.dialog).toBeVisible();
		await expect(publish.trigger).toHaveText("Publish catalog");
	});
});
