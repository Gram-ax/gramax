import { Select } from "@shared-pom/select";
import { catalogTest } from "@web/fixtures/catalog.fixture";
import { expect } from "playwright/test";

catalogTest.use({
	startUrl: "/test-catalog",
	dir: new URL(".", import.meta.url),
	isolated: true,
});

catalogTest.describe("Managing catalog properties", () => {
	catalogTest("create new property type flag", async ({ catalogPage, sharedPage }) => {
		const catalogProperties = await catalogPage.getArticleProperties();
		await catalogProperties.open();

		await catalogProperties.addProperty().click();

		await expect(catalogPage.modal.getByText("New property")).toBeVisible();

		const nameInput = catalogPage.modal.getByRole("textbox", { name: "Name" });
		await nameInput.fill("Test Flag");

		const typeSelect = new Select(
			sharedPage,
			catalogPage.modal.getByRole("combobox").filter({ hasText: "Select a type" }),
		);

		await typeSelect.open();
		const flagItem = await typeSelect.findItemByTitle("Flag");
		await flagItem.click();

		const styleTrigger = catalogPage.modal.getByTestId("style-popover-trigger");

		await styleTrigger.click();
		const redItem = sharedPage.getByTestId("color-tile-picker-item-red");
		await redItem.click();

		const saveButton = catalogPage.modal.getByRole("button", { name: "Add" });
		await saveButton.click();

		await expect(catalogPage.modal.getByText("New property")).toBeHidden();

		// The modal closes before the catalog takes the property in.
		await expect
			.poll(() => catalogPage.catalog("test-catalog").props())
			.toMatchObject({
				properties: expect.arrayContaining([
					expect.objectContaining({ name: "Test Flag", type: "Flag", style: "red" }),
				]),
			});
	});

	catalogTest("create new property type enum", async ({ catalogPage, sharedPage }) => {
		const catalogProperties = await catalogPage.getArticleProperties();
		await catalogProperties.open();

		await catalogProperties.addProperty().click();

		await expect(catalogPage.modal.getByText("New property")).toBeVisible();

		const nameInput = catalogPage.modal.getByRole("textbox", { name: "Name" });
		await nameInput.fill("Test Enum");

		const typeSelect = new Select(
			sharedPage,
			catalogPage.modal.getByRole("combobox").filter({ hasText: "Select a type" }),
		);

		await typeSelect.open();
		const enumItem = await typeSelect.findItemByTitle("One from the list");
		await enumItem.click();

		const styleTrigger = catalogPage.modal.getByTestId("style-popover-trigger");
		await styleTrigger.click();
		const blueItem = sharedPage.getByTestId("color-tile-picker-item-blue");
		await blueItem.click();

		const addValueButton = catalogPage.modal.getByTestId("add-value");
		await addValueButton.click();

		const firstValueRow = catalogPage.modal.getByTestId("value-row").first();
		await firstValueRow.locator("input").fill("SY");

		const saveButton = catalogPage.modal.getByRole("button", { name: "Add" });
		await saveButton.click();

		await expect(catalogPage.modal.getByText("New property")).toBeHidden();

		// The modal closes before the catalog takes the property in.
		await expect
			.poll(() => catalogPage.catalog("test-catalog").props())
			.toMatchObject({
				properties: expect.arrayContaining([
					expect.objectContaining({ name: "Test Enum", type: "Enum", style: "blue", values: ["SY"] }),
				]),
			});
	});

	catalogTest("add enum property value to article", async ({ catalogPage }) => {
		const articleProperties = await catalogPage.getArticleProperties();
		await articleProperties.open();

		await articleProperties.selectEnumValue("Assignee", "SY");
		await articleProperties.close();

		await expect(articleProperties.articleTags.filter({ hasText: "SY" })).toBeVisible();
	});

	catalogTest("add flag property to article", async ({ catalogPage }) => {
		const articleProperties = await catalogPage.getArticleProperties();
		await articleProperties.open();

		await articleProperties.propertyValue("Important").getByRole("checkbox").click();
		await articleProperties.close();

		await expect(articleProperties.articleTags.filter({ hasText: "Important" })).toBeVisible();
	});

	catalogTest("remove flag property from article", async ({ catalogPage }) => {
		const articleProperties = await catalogPage.getArticleProperties();
		await articleProperties.open();
		await articleProperties.propertyValue("Important").getByRole("checkbox").click();
		await articleProperties.close();

		await expect(articleProperties.articleTags.filter({ hasText: "Important" })).toBeVisible();

		const articleProperties2 = await catalogPage.getArticleProperties();
		await articleProperties2.open();
		await articleProperties2.propertyValue("Important").getByRole("checkbox").click();
		await articleProperties2.close();

		await expect(articleProperties.articleTags.filter({ hasText: "Important" })).toHaveCount(0);
	});

	catalogTest("reorder properties in the catalog and article", async ({ catalogPage }) => {
		const articleProperties = await catalogPage.getArticleProperties();
		await articleProperties.open();

		await articleProperties.selectEnumValue("Assignee", "SY");
		await articleProperties.propertyValue("Important").getByRole("checkbox").click();
		await expect(articleProperties.propertyValue("Assignee").getByTestId("property-tag")).toHaveText("SY");
		await expect(articleProperties.propertyValue("Important").getByRole("checkbox")).toBeChecked();
		await expect(catalogPage.page.getByTestId("save-status")).toHaveAttribute("data-state", "saved");

		await articleProperties.move("Assignee", "Important");

		await expect(articleProperties.content.getByTestId("article-property-name")).toHaveText([
			"Assignee",
			"Important",
		]);
		await expect
			.poll(async () => {
				const props = await catalogPage.catalog("test-catalog").props();
				return (props.properties ?? []).map((property: { name: string }) => property.name);
			})
			.toEqual(["Assignee", "Important"]);
		await expect(articleProperties.articleTags).toHaveText(["SY", "Important"]);
	});

	catalogTest("delete property from catalog", async ({ catalogPage, sharedPage }) => {
		const catalogProperties = await catalogPage.getArticleProperties();
		await catalogProperties.open();

		await catalogProperties.openEditor("Important");

		await expect(catalogPage.modal.getByText("Edit property")).toBeVisible();

		const deleteButton = catalogPage.modal.getByRole("button", { name: "Delete" });
		await deleteButton.click();

		const continueButton = sharedPage.getByRole("button", { name: "Continue" });
		await continueButton.click();

		await expect
			.poll(async () => {
				const props = await catalogPage.catalog("test-catalog").props();
				return (props.properties ?? []).map((property: { name: string }) => property.name);
			})
			.toEqual(["Assignee"]);
	});
});
