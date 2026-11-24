import { catalogTest } from "@web/fixtures/catalog.fixture";
import { expect, type Page } from "playwright/test";

export const VIEW_ID = "K6gH5";

const getViewsTrigger = (page: Page) => page.locator('[data-testid="catalog-view-trigger"]:visible');

const openViewsPopover = async (page: Page) => {
	const trigger = getViewsTrigger(page);
	await expect(trigger).toBeVisible();
	await trigger.click();
};

const clickViewItem = async (page: Page) => {
	const viewItem = page.getByTestId("catalog-view-item").nth(0);
	await expect(viewItem).toBeVisible();
	await viewItem.click();
};

export type ViewFixture = {
	applyView: () => Promise<void>;
	removeView: () => Promise<void>;
	openViewsPopover: () => Promise<void>;
	closeViewsPopover: () => Promise<void>;
};

export const viewTest = catalogTest.extend<ViewFixture>({
	openViewsPopover: async ({ sharedPage }, use) => {
		await use(() => openViewsPopover(sharedPage));
	},

	closeViewsPopover: async ({ sharedPage }, use) => {
		await use(async () => {
			const panel = sharedPage.getByRole("dialog");
			await panel.getByTestId("floating-panel-close").click();
			await expect(panel).toBeHidden();
		});
	},

	applyView: async ({ sharedPage }, use) => {
		await use(async () => {
			await openViewsPopover(sharedPage);
			await clickViewItem(sharedPage);
			await expect(sharedPage).toHaveURL((url) => url.searchParams.has("view"));
		});
	},

	removeView: async ({ sharedPage }, use) => {
		await use(async () => {
			await openViewsPopover(sharedPage);
			await clickViewItem(sharedPage);
			await expect(sharedPage).toHaveURL((url) => !url.searchParams.has("view"));
		});
	},
});
