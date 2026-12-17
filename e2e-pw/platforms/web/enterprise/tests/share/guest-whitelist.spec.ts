import { randomUUID } from "node:crypto";
import { expect } from "@playwright/test";
import { stringify } from "yaml";
import { enterpriseTest as test } from "../../fixtures/enterprise.fixture";
import { enableShareMail, invitationMail } from "../../utils/shareMail";
import {
	snapshotConfigFile,
	snapshotResourceConfig,
	withStandConfigLock,
	writeConfigFile,
} from "../../utils/standConfig";
import { catalogShareCards } from "../../utils/standDatabase";
import { isResourceConfigRequest, openCatalog, openShare } from "./share";

test.use({ role: "catalogOwner" });

test("sharing blocks invitations to domains outside the guest whitelist", async ({ sharedPage, request }) => {
	const catalog = "catalog-owner";
	const resource = `gramax-test/${catalog}`;
	const guest = `guest-${randomUUID()}@blocked.example`;
	const eventId = randomUUID();

	await withStandConfigLock(async () => {
		const restoreCatalog = await snapshotResourceConfig(resource);
		const restoreGuests = await snapshotConfigFile("guests.yaml");
		const restoreMail = await snapshotConfigFile("mail-server.yaml");
		try {
			await writeConfigFile(
				"guests.yaml",
				stringify({ sessionDurationHours: 12, whitelistEnabled: true, domains: ["partner.example"] }),
			);
			await enableShareMail();
			await openCatalog(sharedPage, catalog);

			const readConfig = sharedPage.waitForResponse((response) => isResourceConfigRequest(response.url()));
			const popover = await openShare(sharedPage);
			const config = await readConfig;
			expect(config.ok()).toBeTruthy();

			const input = popover.getByPlaceholder("Group, user or email");
			const addReader = popover.getByRole("button", { name: /Add external reader/ });
			await input.fill(`guest-${randomUUID()}@partner.example`);
			await expect(addReader).toBeVisible();
			await input.fill(guest);
			await expect(popover.getByRole("alert")).toHaveText("Email in this domain is not allowed in the space.");
			await expect(addReader).toHaveCount(0);

			const { id, mainBranch, mainBranchProtected, access } = await config.json();
			const authorization = await config.request().headerValue("authorization");
			expect(authorization).toBeTruthy();
			const headers = authorization ? { authorization } : {};
			const saved = await sharedPage.request.post(new URL("../access/set", config.url()).href, {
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
					shareNotification: { eventId },
				},
			});
			expect(saved.status()).toBe(400);
			expect(await saved.json()).toEqual({ reason: "GuestDomainNotAllowed" });

			const after = await sharedPage.request.get(config.url(), { headers });
			expect(after.ok()).toBeTruthy();
			expect((await after.json()).access.externalUsers).toEqual(access.externalUsers);
			expect(await catalogShareCards("catalog-owner@test.com", resource, eventId)).toEqual([]);
			expect(await invitationMail(request, guest, catalog)).toEqual([]);
		} finally {
			await restoreMail();
			await restoreGuests();
			await restoreCatalog();
		}
	});
});
