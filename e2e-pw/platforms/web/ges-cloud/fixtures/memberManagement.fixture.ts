import { type BrowserContext, expect, type Page } from "@playwright/test";
import { GesCloudMembersPom } from "../pom/members.pom";
import { seedMember } from "../utils/runDatabase";
import { excludeMembers, openSeededAccount } from "../utils/seedAccount";
import { gesCloudTest } from "./gesCloud.fixture";

export type ManagedMember = { email: string; page?: Page };
type MemberOptions = { active?: boolean; editor?: boolean; admin?: boolean; aiAgentAccess?: boolean };

type ManagementFixture = {
	settings: GesCloudMembersPom;
	createMember: (options?: MemberOptions) => Promise<ManagedMember>;
	admin: { email: string; settings: GesCloudMembersPom };
};

export const memberManagementTest = gesCloudTest.extend<ManagementFixture>({
	settings: async ({ member, homePage: _homePage }, use) => {
		const settings = new GesCloudMembersPom(member.page);
		await settings.open();
		await use(settings);
	},

	createMember: async ({ settings, member, browser, seedAccount }, use, testInfo) => {
		const emails: string[] = [];
		const contexts: BrowserContext[] = [];
		try {
			await use(async (options = {}) => {
				const email = `manage-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
				emails.push(email);
				await seedMember(member.page, seedAccount, { email, ...options });
				await settings.reload();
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
				// Only an admin actor needs a browser; other active records are inspected through the owner's UI.
				if (options.admin) await openSeededAccount(page, seedAccount, email);
				await settings.refresh();
				await expect(settings.row(email).getByRole("cell", { name: "Active", exact: true })).toBeVisible();
				return { email, page };
			});
		} finally {
			await Promise.all(contexts.map((context) => context.close()));
			// Only this test's disposable users: cleanup remains possible after a failed or cancelled UI operation.
			await excludeMembers(member.page, emails);
		}
	},

	admin: async ({ createMember }, use) => {
		const { email, page } = await createMember({ active: true, admin: true });
		const settings = new GesCloudMembersPom(page);
		await settings.open();
		await use({ email, settings });
	},
});
