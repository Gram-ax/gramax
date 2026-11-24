import type { Page } from "@playwright/test";

/** Holds the matching requests until the test lets them go; released, it lets them through. */
export const holdRequest = async (page: Page, matches: (url: URL) => boolean) => {
	let isHeld = false;
	let release: () => void = () => undefined;
	const released = new Promise<void>((resolve) => {
		release = resolve;
	});

	await page.route(matches, async (route) => {
		isHeld = true;
		await released;
		await route.continue();
	});

	return {
		isHeld: () => isHeld,
		release: async () => {
			release();
			await page.unroute(matches, { behavior: "wait" });
		},
	};
};
