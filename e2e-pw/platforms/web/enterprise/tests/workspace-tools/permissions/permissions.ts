import { expect } from "@playwright/test";
import { toolsTest as test } from "../../../fixtures/workspaceTools.fixture";
import { discardAll, expectToolsState, toolLink } from "../../../utils/toolsApp";
import { TOOLS } from "../../../utils/toolsData";

/**
 * Who may change the workspace tools. Everyone signed in reads them; the workspace editors (the
 * stand's editors list: `editor@test.com`, `catalog-owner@test.com`, `workspace-owner@test.com`)
 * edit them. The stand keeps a stale tools file naming `reader@test.com` Editor, which GES ignores.
 * The role is worker-wide, hence a file per role.
 */
export const describeToolsAccess = (who: string, edits: boolean) =>
	test.describe(`Workspace tools opened by ${who}`, () => {
		test.afterEach(async ({ sharedPage, toolsCatalog }) => {
			if (edits) await discardAll(sharedPage, toolsCatalog);
		});

		test(edits ? "are editable" : "are read-only", async ({ sharedPage, catalogPage, editor }) => {
			await expectToolsState(sharedPage, { status: "ready" });
			await catalogPage.goto(await toolLink(sharedPage, "fragment", TOOLS.disclaimer.id));
			await expect(sharedPage.getByText(TOOLS.disclaimer.text)).toBeVisible();

			if (!edits) {
				await expect(editor.body).toHaveCount(0);
				return;
			}

			await editor.focusAtEnd();
			await editor.type(" edited by the role");
			await editor.forceSave();
			await expectToolsState(sharedPage, { unpublished: 1 });
		});
	});
