import { expect, type Page } from "@playwright/test";
import { setDarkTheme } from "@utils/theme";
import { editorTest } from "@web/fixtures/editor.fixture";

const openIconPicker = async (page: Page) => {
	await page.getByTestId("tb-semi-blocks").click();
	await page.getByText("Icon and emoji").hover();
	const picker = page.getByRole("menu", { name: "Icon and emoji" });
	await expect(picker.getByPlaceholder("Search icon")).toBeVisible();
	return picker;
};

// https://github.com/Gram-ax/gramax/issues/1033
editorTest(
	"default color swatch matches an inserted icon in either theme",
	async ({ editor, sharedPage, basePage }) => {
		// Each step reloads before it sets its theme, so the palette the step before opened leaves nothing behind.
		for (const theme of ["light", "dark"] as const) {
			await editorTest.step(`default color swatch matches an inserted icon in the ${theme} theme`, async () => {
				await sharedPage.reload();
				await basePage.waitForLoad();
				await setDarkTheme(sharedPage, theme === "dark");
				await editor.setMarkdown('Text <icon code="check"/>');
				// biome-ignore lint/plugin: an inserted icon is a bare svg with no role or accessible name
				const insertedIcon = sharedPage.locator(".ProseMirror [data-focusable] svg").first();
				await expect(insertedIcon).toBeVisible();
				const iconColor = await insertedIcon.evaluate((element) => getComputedStyle(element).color);
				await editor.focus();

				// biome-ignore lint/plugin: the picker's color button has no accessible name yet
				const colorButton = (await openIconPicker(sharedPage)).locator("button:has(svg)").last();
				// biome-ignore lint/plugin: the brush on the color button is a bare svg with no role
				const brush = colorButton.locator("svg");
				await expect.soft(brush, "brush on the color button").toHaveCSS("color", iconColor);

				await colorButton.click();
				// biome-ignore lint/plugin: the palette swatches have no role or accessible name yet
				const defaultSwatch = sharedPage
					.locator("[data-radix-popper-content-wrapper] .rounded-sm.border")
					.first();
				await expect
					.soft(defaultSwatch, "first swatch of the palette")
					.toHaveCSS("background-color", iconColor);
			});
		}

		await sharedPage.reload();
		await basePage.waitForLoad();
		await setDarkTheme(sharedPage, false);
	},
);
