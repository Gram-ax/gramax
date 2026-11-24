import { expect } from "@playwright/test";
import { hiddenCatalogFiles } from "../catalog/hidden-catalog/hiddenCatalogFiles";
import { agentTest, openAgentChat } from "./agent.fixture";
import { installAgentLlmRouteMock, uninstallAgentLlmRouteMock } from "./mocks/llmRouteMock";
import { getSuccessfulToolNames, getToolResultContent } from "./mocks/sessionAssertions";

agentTest.use({ startUrl: "/-/-/-/-/open-docs/guide", files: hiddenCatalogFiles });

agentTest.afterEach(async ({ agentPage }) => {
	await uninstallAgentLlmRouteMock(agentPage);
});

agentTest("the agent's catalog list leaves a hidden catalog out", async ({ agentPage }) => {
	await installAgentLlmRouteMock(agentPage, [{ name: "list_catalogs", args: {} }]);
	await expect(agentPage.getByTestId("article-scroll-container")).toBeVisible();

	await openAgentChat(agentPage);
	const input = agentPage.getByPlaceholder("Write a message...");
	await input.fill("list the catalogs");
	await input.press("Enter");

	await expect.poll(() => getSuccessfulToolNames(agentPage)).toContain("list_catalogs");
	const listed = JSON.parse(await getToolResultContent(agentPage, "list_catalogs")) as {
		catalogs: { name: string }[];
	};
	expect(listed.catalogs.map((catalog) => catalog.name)).toEqual(["open-docs"]);
});
