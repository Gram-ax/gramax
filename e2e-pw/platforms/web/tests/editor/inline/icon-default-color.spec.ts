import { expect, type Page } from "@playwright/test";
import { editorTest } from "@web/fixtures/editor.fixture";

const setTheme = (page: Page, theme: "light" | "dark") =>
	page.evaluate((theme) => {
		const key = "app-settings-cache";
		const cache = JSON.parse(window.localStorage.getItem(key) ?? '{"state":{"values":{}},"version":1}');
		cache.state = cache.state ?? {};
		cache.state.values = cache.state.values ?? {};
		cache.state.values.general = { ...cache.state.values.general, theme };
		window.localStorage.setItem(key, JSON.stringify(cache));
	}, theme);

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
		// Each step sets its theme and reloads, so the theme before it leaves nothing behind.
		for (const theme of ["light", "dark"] as const) {
			await editorTest.step(`default color swatch matches an inserted icon in the ${theme} theme`, async () => {
				await setTheme(sharedPage, theme);
				await sharedPage.reload();
				await basePage.waitForLoad();
				// biome-ignore lint/plugin: the theme is a class on the root element, which has no role to select it by
				await expect(sharedPage.locator("html")).toHaveClass(theme);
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
	},
);
