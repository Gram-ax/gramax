import { expect, type Page } from "@playwright/test";
import { GIT_CALL } from "@utils/budgets";
import { gotoWhenReady } from "@utils/navigation";
import { env } from "@utils/utils";
import { expectToolsState } from "@web/enterprise/utils/toolsApp";
import { type GesCloudSeedConfig, resolveGesCloudSeedConfig } from "../../../../scripts/ges-cloud-seed-config";
import { useSeedSession } from "./runDatabase";

/** The account the stand prepared for the worker with this `parallelIndex`. */
export const seedAccountConfig = (parallelIndex: number) => {
	const workers = Number(env("GES_E2E_WORKERS"));
	if (parallelIndex >= workers)
		throw new Error(`The stand prepared accounts for ${workers} workers, run with --workers=${workers} or fewer`);
	return resolveGesCloudSeedConfig({
		account: parallelIndex,
		rootGroup: env.optional("GES_CLOUD_GITLAB_ROOT_GROUP") ?? undefined,
	});
};

/** Opens the organization's home page signed in as one of its members, without waiting for the workspace's tools. */
export const signInAs = async (page: Page, config: GesCloudSeedConfig, email: string) => {
	await useSeedSession(page.context(), config, email);
	await gotoWhenReady(page, `https://${config.organizationId}.gramax.com/`);
};

export const openSeededAccount = async (page: Page, config: GesCloudSeedConfig, email = config.email) => {
	await useSeedSession(page.context(), config, email);
	const [settings] = await Promise.all([
		page.waitForResponse(
			(response) => new URL(response.url()).pathname === "/enterprise-cloud/sso/get-user-settings",
			{ timeout: GIT_CALL },
		),
		gotoWhenReady(page, `https://${config.organizationId}.gramax.com/`),
	]);
	expect(settings.status()).toBe(200);
	const userSettings = await settings.json();
	expect(userSettings.toolsRepository).toBe(config.toolsRepository);
	expect(userSettings.source?.userEmail).toBe(email);
	await expect(page.getByRole("dialog")).toHaveCount(0, { timeout: GIT_CALL });
	await expectToolsState(page, { status: "ready" });
};

export const excludeMembers = async (page: Page, emails: string[]): Promise<void> => {
	if (emails.length === 0) return;
	const status = await page.evaluate(async (emails) => {
		const response = await fetch("/enterprise-cloud/organization/members/exclude", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ emails }),
		});
		return response.status;
	}, emails);
	expect(status, "cleanup of this test's members").toBe(204);
};
