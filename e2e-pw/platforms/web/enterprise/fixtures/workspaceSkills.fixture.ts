import { expect } from "@playwright/test";
import { gotoWhenReady } from "@utils/navigation";
import { AgentChatPom } from "../pom/agentChat.pom";
import { ToolsPanelPom } from "../pom/workspaceTools.pom";
import { type AgentModel, playAgentModel } from "../utils/agentModel";
import { writeLocalCatalog } from "../utils/toolsApp";
import { toolsTest } from "./workspaceTools.fixture";

/** A second ordinary catalog of the workspace, with no skills of its own. */
export const OTHER_ARTICLES = "e2e-other-articles";

const otherCatalog = {
	".doc-root.yaml": "title: E2E other articles\nsyntax: xml\n",
	"guest.md": "---\ntitle: Guest\norder: 1\n---\n\nGuest article\n",
};

export interface WorkspaceSkillsTestFixture {
	/** The model the chat talks to, played by the spec for as long as the test runs. */
	model: AgentModel;
	/** The agent chat, on a new chat with nothing attached once the test loads a page. */
	chat: AgentChatPom;
	skillsPanel: ToolsPanelPom;
	/** Writes the second ordinary catalog and opens its article, as `openArticle` does with the first. */
	openOtherCatalog: () => Promise<void>;
}

export const skillsTest = toolsTest.extend<WorkspaceSkillsTestFixture>({
	model: async ({ sharedPage }, use) => {
		const model = await playAgentModel(sharedPage);
		await use(model);
		await model.stop();
	},

	// Depends on the model: the chat asks for it the moment its panel opens.
	chat: async ({ sharedPage, model: _model }, use) => {
		const chat = new AgentChatPom(sharedPage);
		await chat.forgetChats();
		await use(chat);
	},

	skillsPanel: async ({ sharedPage }, use) => {
		await use(new ToolsPanelPom(sharedPage, "skill"));
	},

	openOtherCatalog: async ({ sharedPage, catalogPage, baseURL }, use) => {
		await use(async () => {
			await writeLocalCatalog(sharedPage, OTHER_ARTICLES, otherCatalog);
			await gotoWhenReady(sharedPage, `${baseURL}/${OTHER_ARTICLES}/guest`);
			await catalogPage.waitForLoad();
			await expect(catalogPage.articleTree).toBeVisible();
		});
	},
});
