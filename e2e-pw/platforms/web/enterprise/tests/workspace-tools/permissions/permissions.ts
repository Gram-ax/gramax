import { expect } from "@playwright/test";
import { skillsTest } from "../../../fixtures/workspaceSkills.fixture";
import { toolsTest as test } from "../../../fixtures/workspaceTools.fixture";
import { discardAll, expectToolsState, toolLink } from "../../../utils/toolsApp";
import { SKILL, TOOLS } from "../../../utils/toolsData";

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

/**
 * A workspace skill follows the same rule: everyone with the workspace attaches it in the agent chat, and its
 * article, reached from the chat, is editable for the workspace editors alone.
 */
export const describeSkillsAccess = (who: string, edits: boolean) =>
	skillsTest.describe(`A workspace skill opened by ${who}`, () => {
		skillsTest.afterEach(async ({ sharedPage, toolsCatalog }) => {
			if (edits) await discardAll(sharedPage, toolsCatalog);
		});

		skillsTest(
			`is offered in the chat's skills menu and opens ${edits ? "editable" : "read-only"}`,
			async ({ sharedPage, chat, editor, openArticle }) => {
				await openArticle();
				await chat.open();
				await chat.attachWorkspaceSkill(TOOLS.skill.id, TOOLS.skill.title);

				const target = await toolLink(sharedPage, "skill", TOOLS.skill.id);
				await chat.skillTag(TOOLS.skill.title).click();
				await expect(sharedPage).toHaveURL((current) => current.pathname === target);
				await expect(sharedPage.getByText(SKILL.instruction, { exact: true })).toBeVisible();

				if (!edits) {
					await expect(editor.body).toHaveCount(0);
					return;
				}

				await editor.focusAtEnd();
				await editor.type(" edited by the role");
				await editor.forceSave();
				await expectToolsState(sharedPage, { unpublished: 1 });
			},
		);
	});
