import { expect, test } from "@playwright/test";

test.use({ locale: "en-US" });

test("shows the storage error page when the browser blocks localStorage", async ({ page }) => {
	const unhandledErrors: string[] = [];
	page.on("pageerror", (error) => unhandledErrors.push(error.message));
	await page.addInitScript(() => {
		Object.defineProperty(window, "localStorage", {
			configurable: true,
			get() {
				throw new DOMException("Site data is blocked", "SecurityError");
			},
		});
	});

	await page.goto("/");

	await expect(page.getByText("Gramax couldn't access browser storage", { exact: true })).toBeVisible();
	await expect(page.getByText(/^If you're in a private window, open /)).toBeVisible();
	await expect(page.getByText("Site data is blocked")).toHaveCount(0);
	await page.getByRole("button", { name: "Technical Details" }).click();
	await expect(page.getByText(/SecurityError: Site data is blocked/)).toBeVisible();
	expect(unhandledErrors).toEqual([]);
});
