import { catalogTest } from "@web/fixtures/catalog.fixture";
import type CatalogPage from "@web/pom/catalog.page";
import { filesUnder } from "@web/utils/workspaceFiles";
import path from "path";
import { expect, type Page } from "playwright/test";

const svgPath = path.join(new URL(".", import.meta.url).pathname, "fixtures/logo.svg");
const pngPath = path.join(new URL(".", import.meta.url).pathname, "data/attachment.png");

catalogTest.use({
	startUrl: "/test-catalog",
	dir: new URL(".", import.meta.url),
	isolated: true,
	answeredServices: ["icon-categories"],
});

/** Opens the logo picker from catalog settings. The trigger reads the placeholder, or the logo set before. */
const openIconPicker = async (catalogPage: CatalogPage, sharedPage: Page, trigger: string) => {
	await catalogPage.openCatalogSettings();
	await expect(catalogPage.modal.getByText("Logo", { exact: true }).first()).toBeVisible();

	await catalogPage.modal.getByText(trigger).first().click();

	await expect(sharedPage.getByRole("radio", { name: "Emoji" })).toBeVisible();
	await expect(sharedPage.getByText("Upload")).toBeVisible();
};

/** Uploads `file` through the logo picker whose trigger is the `index`-th one reading `trigger`. */
const uploadLogo = async (catalogPage: CatalogPage, sharedPage: Page, trigger: string, index: number, file: string) => {
	await catalogPage.modal.getByText(trigger, { exact: true }).nth(index).click();
	await sharedPage.getByText("Upload").click();
	const chooser = sharedPage.waitForEvent("filechooser");
	await sharedPage.getByText("Select a file").click();
	await (await chooser).setFiles([file]);
	await sharedPage.keyboard.press("Escape");
};

catalogTest.describe("Managing catalog appearance settings", () => {
	// Each save replaces the logo, so every kind is set over the one before it.
	catalogTest("Set catalog logo as icon, then emoji, then image", async ({ catalogPage, sharedPage }) => {
		const navigationTop = sharedPage.getByTestId("left-navigation-top");

		await catalogTest.step("Set catalog logo as icon", async () => {
			await openIconPicker(catalogPage, sharedPage, "Icon / Emoji / Custom logo");

			// biome-ignore lint/plugin: icon picker items have no role or name; the icon's label shows only in a hover tooltip
			await sharedPage.locator(".group\\/menu-item:has(.lucide-baseline)").click();

			await sharedPage.keyboard.press("Escape");

			await catalogPage.saveSettings();

			await expect(navigationTop).toBeVisible();
			// biome-ignore lint/plugin: the icon logo is a bare lucide svg with no role, name or test id to select by
			await expect(navigationTop.locator(".lucide-baseline")).toBeVisible();
		});

		await catalogTest.step("Set catalog logo as emoji", async () => {
			// The picker trigger now names the icon picked in the previous step.
			await openIconPicker(catalogPage, sharedPage, "baseline");

			await sharedPage.getByRole("radio", { name: "Emoji" }).click();
			await sharedPage.getByText("😁").click();

			await sharedPage.keyboard.press("Escape");

			await catalogPage.saveSettings();

			await expect(navigationTop).toBeVisible();
			await expect(navigationTop.getByTestId("catalog-logo-emoji")).toBeVisible();
		});

		await catalogTest.step("Set catalog logo as image", async () => {
			// An emoji logo has no label; the trigger shows the emoji itself.
			await openIconPicker(catalogPage, sharedPage, "😁");

			await sharedPage.getByText("Upload").click();
			const chooser = sharedPage.waitForEvent("filechooser");
			await sharedPage.getByText("Select a file").click();
			await (await chooser).setFiles([svgPath]);

			await catalogPage.modal.getByText("logo.svg").first().click();

			await catalogPage.saveSettings();

			await expect(navigationTop).toBeVisible();
			await expect(navigationTop.getByTestId("catalog-logo-image")).toBeVisible();
		});
	});

	// Catalogs saved before the dark logo got a file name of its own point both themes at one file.
	catalogTest(
		"Replacing both logos of a catalog whose themes share one file removes that file",
		async ({ catalogPage, sharedPage }) => {
			await catalogPage.createFileTree(sharedPage, {
				"test-catalog": {
					".doc-root.yml": "title: Test Catalog\nlogo: logo.svg\nlogo_dark: logo.svg\n",
					"logo.svg":
						'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect width="24" height="24"/></svg>',
				},
			});
			await sharedPage.reload();
			await catalogPage.waitForLoad();

			await catalogPage.openCatalogSettings();
			await expect(catalogPage.modal.getByText("logo.svg", { exact: true })).toHaveCount(2);
			await uploadLogo(catalogPage, sharedPage, "logo.svg", 0, pngPath);
			await uploadLogo(catalogPage, sharedPage, "logo.svg", 1, svgPath);
			await catalogPage.saveSettings();

			expect((await filesUnder(sharedPage, "test-catalog")).filter((file) => /\/logo/.test(file)).sort()).toEqual(
				["test-catalog/logo.png", "test-catalog/logo_dark.svg"],
			);
		},
	);
});
