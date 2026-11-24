import { createDefaultCredentials, loginViaApi, waitForHydration } from "@docportal/utils";
import { expect, test } from "@playwright/test";
import { env } from "@utils/utils";

/**
 * The reader and the admin page are one platform ("docportal"), so `isDocportal` is true on the reader too.
 * `EditWorkspaceFormBody` locks its services and the save button on it, which is only right while the form
 * cannot be reached from a reader page: the settings entry has to stay out of it.
 */

const catalog = env("GX_E2E_GIT_TEST_REPO");
const settingsTitle = /^(Settings|Настройки)$/;

for (const signedIn of [false, true]) {
	test.describe(`DocPortal reader, ${signedIn ? "signed in" : "anonymous"}`, () => {
		test.beforeEach(async ({ page, baseURL }) => {
			if (signedIn) await loginViaApi(page, createDefaultCredentials(), baseURL ?? "");
		});

		for (const path of ["/", `/${catalog}`]) {
			test(`${path} has no settings entry and no workspace form`, async ({ page }) => {
				await page.goto(path, { waitUntil: "domcontentloaded" });
				await waitForHydration(page);

				await expect(page.getByRole("menuitem", { name: settingsTitle })).toHaveCount(0);
				await expect(page.getByRole("button", { name: settingsTitle })).toHaveCount(0);
				await expect(page.getByRole("dialog")).toHaveCount(0);
			});
		}
	});
}
