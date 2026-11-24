import { type BrowserContext, expect, type Page } from "@playwright/test";
import { GES_CLOUD_SIGN_UP, REMOTE_LIST } from "@utils/budgets";
import { gotoWhenReady } from "@utils/navigation";
import { GesCloudMembersPom } from "../pom/members.pom";
import { GesCloudSignInPom } from "../pom/signIn.pom";
import { waitForInviteUrl, waitForSignInCode } from "../utils/mailpit";
import { gesCloudTest } from "./gesCloud.fixture";

export type ManagedMember = { email: string; page?: Page };
type MemberOptions = { active?: boolean; editor?: boolean; admin?: boolean; aiAgentAccess?: boolean };

type ManagementFixture = {
	settings: GesCloudMembersPom;
	createMember: (options?: MemberOptions) => Promise<ManagedMember>;
};

export const memberManagementTest = gesCloudTest.extend<ManagementFixture>({
	settings: async ({ member, homePage: _homePage }, use) => {
		const settings = new GesCloudMembersPom(member.page);
		await settings.open();
		await use(settings);
	},

	createMember: async ({ settings, member, browser }, use, testInfo) => {
		const emails: string[] = [];
		const contexts: BrowserContext[] = [];
		try {
			await use(async (options = {}) => {
				const email = `manage-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
				await settings.openInvite();
				await settings.emailInput.fill(email);
				await settings.editorSwitch.setChecked(Boolean(options.editor || options.admin));
				if (options.admin) await settings.inviteForm.getByRole("switch", { name: /^Admin / }).check();
				if (options.aiAgentAccess) {
					await settings.inviteForm.getByRole("switch", { name: /^AI agent access / }).check();
				}
				await settings.submitInvite.click();
				await expect(settings.inviteForm).toBeHidden({ timeout: REMOTE_LIST });
				emails.push(email);
				await expect(settings.row(email)).toBeVisible();
				if (!options.active) return { email };

				const { baseURL, locale, ignoreHTTPSErrors } = testInfo.project.use;
				const context = await browser.newContext({ baseURL, locale, ignoreHTTPSErrors });
				contexts.push(context);
				await context.addInitScript(() => {
					window.localStorage.setItem("NO_DESKTOP", "1");
					window.localStorage.setItem("NO_PRINT", "1");
				});
				const page = await context.newPage();
				await gotoWhenReady(page, await waitForInviteUrl(email));
				const signIn = new GesCloudSignInPom(page);
				await signIn.requestCode(email);
				await signIn.enterCode(await waitForSignInCode(email, 2));
				await page.waitForURL((url) => url.hostname === `${member.organizationId}.gramax.com`, {
					timeout: GES_CLOUD_SIGN_UP,
				});
				await settings.refresh();
				await expect(settings.row(email).getByRole("cell", { name: "Active", exact: true })).toBeVisible();
				return { email, page };
			});
		} finally {
			await Promise.all(contexts.map((context) => context.close()));
			// Only this test's disposable users: cleanup remains possible after a failed or cancelled UI operation.
			if (emails.length > 0) {
				const status = await member.page.evaluate(async (emails) => {
					const response = await fetch("/enterprise-cloud/organization/members/exclude", {
						method: "POST",
						headers: { "Content-Type": "application/json" },
						body: JSON.stringify({ emails }),
					});
					return response.status;
				}, emails);
				expect(status, "cleanup of this test's members").toBe(204);
			}
		}
	},
});
