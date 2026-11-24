import { waitForHydration } from "@docportal/utils";
import { expect, test } from "@playwright/test";
import { env } from "@utils/utils";

const catalog = env("GX_E2E_GIT_TEST_REPO");

test("the copy-link icon stays on the line of the title's last word", async ({ page }) => {
	await page.goto(`/${catalog}`, { waitUntil: "domcontentloaded" });
	await waitForHydration(page);

	const title = page.getByRole("heading", { level: 1 });
	const copyLink = title.getByRole("link");
	await expect(copyLink).toHaveCount(1);
	const icon = await copyLink.elementHandle();

	// The title is narrowed to the width of its own text: the text still fits, the icon after it does not.
	const lines = await title.evaluate((heading, anchor) => {
		const textRange = document.createRange();
		textRange.setStart(heading, 0);
		textRange.setEndBefore(anchor);

		heading.style.width = "max-content";
		heading.style.width = `${Math.ceil(textRange.getBoundingClientRect().width)}px`;

		const lastWordLine = Array.from(textRange.getClientRects()).at(-1);
		const iconBox = anchor.getBoundingClientRect();
		return {
			lastWordTop: lastWordLine.top,
			iconCenter: iconBox.top + iconBox.height / 2,
			lastWordBottom: lastWordLine.bottom,
		};
	}, icon);

	expect(lines.iconCenter).toBeGreaterThan(lines.lastWordTop);
	expect(lines.iconCenter).toBeLessThan(lines.lastWordBottom);
});
