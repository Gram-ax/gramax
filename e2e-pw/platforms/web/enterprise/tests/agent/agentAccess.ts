import { expect, type Page } from "@playwright/test";
import { APP_READY } from "@utils/budgets";
import { enterpriseTest as test } from "../../fixtures/enterprise.fixture";
import { openHome } from "../catalog-delete/catalogCards";

const EDITOR_ROLE_REQUIRED = "ai_editor_role_required";

const isAvailableCatalogs = (url: string) => new URL(url).pathname.endsWith("/enterprise/catalogs/available");

const catchAgentAccess = async (page: Page, catalog: string) => {
	await openHome(page, catalog);
	const gesRequest = page.waitForRequest((request) => isAvailableCatalogs(request.url()), { timeout: APP_READY });
	await page.reload({ waitUntil: "domcontentloaded" });
	const request = await gesRequest;
	const { authorization } = await request.allHeaders();
	return { agentUrl: `${new URL(request.url()).origin}/ai-agent`, headers: { authorization } };
};

export const describeAgentAccess = (who: string, catalog: string, isAllowed: boolean) => {
	const verdict = isAllowed ? "lets the request past the access check" : `refuses with ${EDITOR_ROLE_REQUIRED}`;

	const assertAccess = async (response: Awaited<ReturnType<Page["request"]["get"]>>) => {
		if (isAllowed) {
			expect(response.status()).not.toBe(403);
			return;
		}
		expect(response.status()).toBe(403);
		expect(await response.json()).toMatchObject({ error: { code: EDITOR_ROLE_REQUIRED } });
	};

	test.describe(`GES AI agent access for ${who}`, () => {
		test(`the healthcheck ${verdict}`, async ({ sharedPage }) => {
			const { agentUrl, headers } = await catchAgentAccess(sharedPage, catalog);

			await assertAccess(await sharedPage.request.get(`${agentUrl}/healthcheck`, { headers }));
		});

		test(`the chat ${verdict}`, async ({ sharedPage }) => {
			const { agentUrl, headers } = await catchAgentAccess(sharedPage, catalog);

			await assertAccess(await sharedPage.request.post(`${agentUrl}/chat`, { headers, data: {} }));
		});
	});
};
