import { expect, type Locator } from "@playwright/test";
import { md } from "@utils/utils";
import { editorTest } from "@web/fixtures/editor.fixture";

const channel = (c: string) => {
	const v = Number(c) / 255;
	return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};

const luminance = (rgb: string) => {
	const [r = "0", g = "0", b = "0"] = rgb.match(/[\d.]+/g) ?? [];
	return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
};

const contrast = (a: string, b: string) => {
	const hi = Math.max(luminance(a), luminance(b));
	const lo = Math.min(luminance(a), luminance(b));
	return (hi + 0.05) / (lo + 0.05);
};

const colors = (trigger: Locator) =>
	trigger.evaluate((button) => ({
		background: getComputedStyle(button).backgroundColor,
		icon: getComputedStyle(button.querySelector("svg") ?? button).color,
	}));

editorTest.describe("Icon picker color", () => {
	editorTest("color button shows the marker icon on its own background", async ({ editor, sharedPage }) => {
		await editor.setMarkdown(md`
			text(*)
		`);
		await editor.clickToolbar("semiBlocks");
		await sharedPage.getByRole("menuitem", { name: "Icon" }).hover();

		const search = sharedPage.getByPlaceholder("Search icon");
		await expect(search).toBeVisible();
		const trigger = search.locator("xpath=ancestor::div[.//button][1]").locator("button").last();
		await expect(trigger).toBeVisible();

		const { background, icon } = await colors(trigger);
		expect(contrast(background, icon), `icon ${icon} on ${background}`).toBeGreaterThan(3);
	});
});
