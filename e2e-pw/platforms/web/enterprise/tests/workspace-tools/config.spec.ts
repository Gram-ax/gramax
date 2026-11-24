import { expect } from "@playwright/test";
import { CATALOG_OPEN } from "@utils/budgets";
import { toolsTest as test } from "../../fixtures/workspaceTools.fixture";
import {
	configuredToolsRepository,
	expectToolsState,
	refreshWorkspaceConfig,
	setConfiguredToolsRepository,
	toolsState,
} from "../../utils/toolsApp";
import { toolsRepoPath } from "../../utils/toolsRepo";

test.describe("Tools repository path from GES", () => {
	test.afterEach(async ({ sharedPage, reload }) => {
		if ((await configuredToolsRepository(sharedPage)) !== toolsRepoPath()) {
			await setConfiguredToolsRepository(sharedPage, toolsRepoPath());
			await reload();
		}
	});

	test("reaches a workspace that lacks it, without signing in again", async ({
		sharedPage,
		sso,
		toolsCatalog,
		reload,
	}) => {
		await expectToolsState(sharedPage, { status: "ready" });

		await test.step("a workspace added before GES knew the path has the feature off", async () => {
			await setConfiguredToolsRepository(sharedPage, null);
			await reload();
			await expect.poll(() => toolsState(sharedPage)).toEqual({ enabled: false });
		});

		await test.step("the next config refresh brings the path and turns the feature on", async () => {
			await refreshWorkspaceConfig(sharedPage);
			expect(await configuredToolsRepository(sharedPage)).toBe(toolsRepoPath());
			await expectToolsState(sharedPage, { catalogName: toolsCatalog, status: "ready" }, CATALOG_OPEN);
			await expect(sso.accountButton).toBeVisible();
			await expect(sso.signInButton).toHaveCount(0);
		});

		await test.step("and it stays in the config on disk", async () => {
			await reload();
			expect(await configuredToolsRepository(sharedPage)).toBe(toolsRepoPath());
			await expectToolsState(sharedPage, { catalogName: toolsCatalog, status: "ready" });
		});
	});
});
