import { expect } from "@playwright/test";
import { agentTest, agentTestOptions, openAgentChat } from "./agent.fixture";
import { installAgentLlmRouteMock, type PlannedCall, uninstallAgentLlmRouteMock } from "./mocks/llmRouteMock";
import { getSuccessfulToolNames, getToolResultContent } from "./mocks/sessionAssertions";

const CATALOG = "agent-test";

agentTest.use({
	...agentTestOptions,
	files: {
		[CATALOG]: {
			"doc-root.yml": "title: Agent Test\nsyntax: xml\n",
			"test-article.md": "---\ntitle: Test Article\n---\n\n# Hello\n\n## Nested heading\n\nOriginal body",
			"target-cat/_index.md": "---\ntitle: Target Cat\n---\n",
			"target-cat/nested-article.md": "---\ntitle: Nested Article\n---\n\nNested body",
		},
	},
});

const depthCalls: PlannedCall[] = [
	{ name: "get_navigation", args: { catalogName: CATALOG, depth: 1 } },
	{ name: "get_catalog_item_headings", args: { catalogName: CATALOG, itemPath: "test-article.md", depth: 1 } },
];

agentTest.afterEach(async ({ agentPage }) => {
	await uninstallAgentLlmRouteMock(agentPage);
});

agentTest("cuts both trees at the requested depth and marks hidden children", async ({ agentPage, catalogPage }) => {
	await installAgentLlmRouteMock(agentPage, depthCalls);
	await catalogPage.waitForLoad();

	await openAgentChat(agentPage);
	const chat = agentPage.locator('[data-floating-panel-id="agent-chat"]');
	const input = chat.getByRole("textbox");
	await input.fill("show trees at depth 1");
	await input.press("Enter");

	await expect
		.poll(async () => {
			const names = await getSuccessfulToolNames(agentPage);
			return depthCalls.every((call) => names.includes(call.name));
		})
		.toBe(true);

	const navigation = await getToolResultContent(agentPage, "get_navigation");
	const { navigationTree } = JSON.parse(navigation) as { navigationTree: string };

	expect(navigationTree.split("\n")).toEqual([
		'раздел "Agent Test"',
		'  статья "Свойства каталога" [@properties]',
		'  статья "Test Article"',
		'  раздел "Target Cat" [target-cat/] … (+1)',
	]);

	const item = await getToolResultContent(agentPage, "get_catalog_item_headings");
	const { headings } = JSON.parse(item) as { headings: string };

	expect(headings.split("\n")).toEqual(['"Hello" [hello] …']);
});
