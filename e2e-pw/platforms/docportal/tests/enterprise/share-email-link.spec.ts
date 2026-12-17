import { randomUUID } from "node:crypto";
import { waitForHydration } from "@docportal/utils";
import { expect, test } from "@playwright/test";
import { APP_READY, CATALOG_OPEN } from "@utils/budgets";
import { env } from "@utils/utils";
import { enableShareMail, openMailLink, receivedMail } from "@web/enterprise/utils/shareMail";
import {
	snapshotConfigFile,
	snapshotResourceConfig,
	withStandConfigLock,
	writeConfigFile,
} from "@web/enterprise/utils/standConfig";
import { stringify } from "yaml";
import { startDocportal } from "./docportalServer";
import { getWorkspaceOwnerToken } from "./workspaceOwnerToken";

test("an external reader opens the invited catalog from its email in a fresh portal session", async ({
	page,
	request,
	browser,
}) => {
	test.setTimeout(180_000);
	const catalog = "catalog-owner";
	const resourceId = `gramax-test/${catalog}`;
	const guest = `reader-${randomUUID()}@partner.example`;
	const title = "Guide for invited readers";
	await withStandConfigLock(async () => {
		const restoreCatalog = await snapshotResourceConfig(resourceId);
		const restoreGuests = await snapshotConfigFile("guests.yaml");
		const restoreMail = await snapshotConfigFile("mail-server.yaml");
		const portal = await startDocportal({
			[catalog]: {
				".doc-root.yaml": `title: ${catalog}\n`,
				"guide.md": `---\ntitle: ${title}\n---\n\nOnly shared with invited readers.\n`,
			},
		});
		try {
			await writeConfigFile(
				"guests.yaml",
				stringify({ sessionDurationHours: 12, whitelistEnabled: true, domains: ["partner.example"] }),
			);
			await enableShareMail();
			const headers = { Authorization: `Bearer ${await getWorkspaceOwnerToken(`${portal.url}/`)}` };
			const ges = env("GES_URL");
			const config = await request.get(`${ges}/enterprise/config/resources/getOne`, {
				headers,
				params: { resourceId },
			});
			expect(config.ok()).toBeTruthy();
			const { id, mainBranch, mainBranchProtected, access } = await config.json();
			const save = await request.post(`${ges}/enterprise/config/access/set`, {
				headers,
				data: {
					resources: {
						upserts: [
							{
								id,
								mainBranch,
								mainBranchProtected,
								access: {
									...access,
									externalUsers: [...access.externalUsers, { value: guest, role: "reader" }],
								},
							},
						],
					},
					shareNotification: { eventId: randomUUID() },
				},
			});
			expect(save.ok()).toBeTruthy();
			const invitation = await receivedMail(request, guest, catalog);
			const portalPage = await openMailLink(page, invitation.HTML);
			await waitForHydration(portalPage);
			const email = portalPage.getByRole("textbox", { name: "Email" });
			await expect(email).toBeVisible({ timeout: CATALOG_OPEN });
			await expect(portalPage.getByRole("heading", { name: title })).toHaveCount(0);
			await email.fill(guest);
			const [sendCode] = await Promise.all([
				portalPage.waitForResponse((response) => new URL(response.url()).pathname === "/api/auth/mailSendOTP"),
				portalPage.getByRole("button", { name: "Send code", exact: true }).click(),
			]);
			expect(sendCode.ok()).toBeTruthy();
			const code = (await receivedMail(request, guest, "Одноразовый код")).Text.match(/\b\d{6}\b/);
			expect(code).toBeTruthy();
			const summaryResponse = portalPage.waitForResponse((response) =>
				new URL(response.url()).pathname.endsWith("/enterprise/notifications/summary"),
			);
			await portalPage.getByRole("textbox", { name: "Access code" }).fill(code![0]);
			await expect(portalPage.getByRole("heading", { name: title, exact: true })).toBeVisible({
				timeout: CATALOG_OPEN,
			});
			expect(new URL(portalPage.url()).origin).toBe(portal.url);
			expect(new URL(portalPage.url()).pathname.split("/")[1]).toBe(catalog);
			await expect(portalPage.getByText("Only shared with invited readers.", { exact: true })).toBeVisible();
			await expect(portalPage.getByTestId("article-editor")).toHaveCount(0);
			expect(await (await summaryResponse).json()).toMatchObject({ unread: 1 });
			await expect(portalPage.getByTestId("notifications-avatar-counter")).toHaveText("1", {
				timeout: APP_READY,
			});
			await expect(portalPage.getByTestId("notification-popup")).toHaveCount(0);
			await portalPage.getByRole("button", { name: "Account" }).click();
			await portalPage.getByRole("menuitem", { name: "Notifications" }).click();
			await expect(portalPage.getByRole("article").filter({ hasText: /shared.*catalog.owner/i })).toHaveCount(1);

			const revoked = await request.post(`${ges}/enterprise/config/access/set`, {
				headers,
				data: { resources: { upserts: [{ id, mainBranch, mainBranchProtected, access }] } },
			});
			expect(revoked.ok()).toBeTruthy();
			const signedInLink = await openMailLink(portalPage, invitation.HTML);
			await waitForHydration(signedInLink);
			await expect(signedInLink.getByText("Only shared with invited readers.", { exact: true })).toHaveCount(0);
			const clean = await browser.newContext({ ignoreHTTPSErrors: true });
			try {
				const oldLink = await openMailLink(await clean.newPage(), invitation.HTML);
				await waitForHydration(oldLink);
				await expect(oldLink.getByRole("textbox", { name: "Email" })).toBeVisible();
				await expect(oldLink.getByText("Only shared with invited readers.", { exact: true })).toHaveCount(0);
			} finally {
				await clean.close();
			}
		} finally {
			await portal.stop();
			await restoreMail();
			await restoreGuests();
			await restoreCatalog();
		}
	});
});
