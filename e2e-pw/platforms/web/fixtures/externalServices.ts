import type { Page, Route } from "@playwright/test";

/**
 * A service on the internet the web build calls, answered inside the browser instead. Routed per test:
 * while any route is set, Playwright turns the HTTP cache off.
 */
export type ExternalService = "plantuml" | "icon-categories";

const routes: Record<ExternalService, { url: string; handler: (route: Route) => Promise<void> }> = {
	// Matched by the path the client appends (`requestPlantUmlDiagram.ts`), whatever renderer the build names.
	plantuml: {
		url: "**/convert/plantuml",
		handler: (route) =>
			route.fulfill({
				contentType: "image/svg+xml",
				body: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>',
			}),
	},
	// Hardcoded in `IconDataStore.ts`; an empty answer is what the icon picker shows offline.
	"icon-categories": { url: "https://lucide.dev/api/categories", handler: (route) => route.fulfill({ json: {} }) },
};

export const withExternalServicesAnswered = async (
	page: Page,
	services: ExternalService[],
	use: () => Promise<void>,
) => {
	for (const service of services) await page.route(routes[service].url, routes[service].handler);
	try {
		await use();
	} finally {
		for (const service of services) await page.unroute(routes[service].url, routes[service].handler);
	}
};
