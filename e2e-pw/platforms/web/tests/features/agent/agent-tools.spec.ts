import { expect } from "@playwright/test";
import { agentTest, agentTestOptions, openAgentChat } from "./agent.fixture";

agentTest.use(agentTestOptions);

import { catalogItemExists } from "./mocks/catalogAssertions";
import { installAgentLlmRouteMock, type PlannedCall, uninstallAgentLlmRouteMock } from "./mocks/llmRouteMock";
import { getFailedToolErrors, getInvokedToolNames, getToolResults } from "./mocks/sessionAssertions";

const CATALOG = "agent-test";
const CREATED_ITEM = "e2e-temp.md";
const MOVE_TARGET = "target-cat/e2e-temp.md";
const WRITTEN_BODY = "E2E updated body.";

const read = (itemPath: string): PlannedCall => ({
	name: "read_catalog_item",
	args: { catalogName: CATALOG, itemPath },
});

/**
 * `shows` is what the step's own result has to contain (a string) or match (a pattern). A step that
 * changes the catalog is followed by a read that shows the change: create, write, move and delete each
 * leave a trace a later step reads, so the scenario cannot pass with any of them doing nothing.
 */
const steps: { call: PlannedCall; shows?: string | RegExp }[] = [
	{ call: { name: "list_catalogs", args: {} }, shows: CATALOG },
	{ call: { name: "get_navigation", args: { catalogName: CATALOG } }, shows: "Test Article" },
	{ call: { name: "create_catalog_item", args: { catalogName: CATALOG, itemPath: "e2e-temp", title: "E2E Temp" } } },
	{ call: read(CREATED_ITEM), shows: "title: E2E Temp" },
	{ call: read("test-article.md"), shows: "Original body" },
	{
		call: { name: "get_catalog_item_headings", args: { catalogName: CATALOG, itemPath: "test-article.md" } },
		shows: "[hello]",
	},
	{
		call: { name: "search_catalogs", args: { query: "Hello", catalogName: CATALOG } },
		shows: /"itemPath":\s*"test-article"/,
	},
	{
		call: {
			name: "write_catalog_item",
			args: {
				catalogName: CATALOG,
				itemPath: CREATED_ITEM,
				content: `---\ntitle: "Updated by agent"\n---\n\n${WRITTEN_BODY}\n`,
			},
		},
	},
	{ call: read(CREATED_ITEM), shows: WRITTEN_BODY },
	{
		call: {
			name: "move_catalog_item",
			args: { catalogName: CATALOG, fromItemPath: CREATED_ITEM, toItemPath: MOVE_TARGET },
		},
	},
	{ call: read(MOVE_TARGET), shows: WRITTEN_BODY },
	{ call: { name: "delete_catalog_item", args: { catalogName: CATALOG, itemPath: MOVE_TARGET } } },
];
const plannedCalls = steps.map((step) => step.call);

const EXCLUDED_TOOLS = ["read_document", "save_chat_attachment", "git_inspect", "git_discard"] as const;

agentTest.afterEach(async ({ agentPage }) => {
	await uninstallAgentLlmRouteMock(agentPage);
});

agentTest("runs tool scenario and applies catalog side effects", async ({ agentPage }) => {
	await installAgentLlmRouteMock(agentPage, plannedCalls);
	await expect(agentPage.getByTestId("article-scroll-container")).toBeVisible();

	await openAgentChat(agentPage);
	// biome-ignore lint/plugin: the floating agent panel has no role to select by yet
	const chat = agentPage.locator('[data-floating-panel-id="agent-chat"]');
	await expect(chat).toBeVisible();
	const input = chat.getByRole("textbox");
	await input.fill("run e2e tool scenario");
	await input.press("Enter");

	await expect.poll(async () => (await getToolResults(agentPage)).length).toBe(steps.length);

	const failed = await getFailedToolErrors(agentPage);
	expect(failed, `failed tools: ${failed.join("; ")}`).toEqual([]);

	const results = await getToolResults(agentPage);
	expect(results.map((result) => result.name)).toEqual(plannedCalls.map((call) => call.name));
	for (const [index, { call, shows }] of steps.entries()) {
		if (shows) expect(results[index].content, `step ${index + 1}, ${call.name}`).toMatch(shows);
	}

	const invoked = await getInvokedToolNames(agentPage);
	for (const name of EXCLUDED_TOOLS) {
		expect(invoked).not.toContain(name);
	}

	await expect.poll(() => catalogItemExists(agentPage, CATALOG, MOVE_TARGET)).toBe(false);
	await expect.poll(() => catalogItemExists(agentPage, CATALOG, CREATED_ITEM)).toBe(false);
});
