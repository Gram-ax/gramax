import { expect, test } from "@playwright/test";

test("the loading screen fits the window without scrollbars", async ({ page }) => {
	// The loader is up only while the backend starts; holding its wasm keeps it on screen for the checks.
	let release: () => void;
	const held = new Promise<void>((resolve) => {
		release = resolve;
	});
	await page.route("**/*.wasm", async (route) => {
		await held;
		await route.continue().catch(() => undefined);
	});

	await page.goto("/", { waitUntil: "commit" });
	await expect(page.getByRole("progressbar", { name: "app-loader" })).toBeVisible();

	const overflow = await page.evaluate(() => {
		const found: string[] = [];
		const root = document.documentElement;
		if (window.innerWidth > root.clientWidth) found.push("viewport: vertical scrollbar");
		if (window.innerHeight > root.clientHeight) found.push("viewport: horizontal scrollbar");

		// body clips its overflow in Chromium, so a box that sticks out shows no scrollbar here; it does elsewhere.
		let el = document.querySelector('[data-qa="loader"]');
		while (el && el !== document.body) {
			const style = getComputedStyle(el);
			const rect = el.getBoundingClientRect();
			const bottom = rect.bottom + Number.parseFloat(style.marginBottom);
			const right = rect.right + Number.parseFloat(style.marginRight);
			if (bottom > window.innerHeight) found.push(`${el.tagName}.${el.className}: bottom ${bottom}`);
			if (right > window.innerWidth) found.push(`${el.tagName}.${el.className}: right ${right}`);
			el = el.parentElement;
		}
		return found;
	});

	release();
	expect(overflow).toEqual([]);
});
