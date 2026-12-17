import { expect } from "@playwright/test";
import { evaluateOnApp } from "@utils/app";
import { agentTest, agentTestOptions, openAgentChat } from "./agent.fixture";
import { installAgentLlmRouteMock, uninstallAgentLlmRouteMock } from "./mocks/llmRouteMock";
import { getFailedToolErrors, getToolResults } from "./mocks/sessionAssertions";

const CATALOG = "agent-test";
const VIEW = '<view groupby="Status" select="Status" display="Table" />';
const UPDATED_VIEW =
	'<view defs="hierarchy=none,Deadline=none" orderby="Deadline" groupby="Status" select="Status,Deadline" display="Table" />';
const BEFORE_VIEW = "Вступление с **важным текстом**.";
const AFTER_VIEW = "## Примечания\n\nТекст после представления.";
const ARTICLE = `---\ntitle: План\n---\n\n${BEFORE_VIEW}\n\n${VIEW}\n\n${AFTER_VIEW}\n`;

agentTest.use({
	...agentTestOptions,
	startUrl: "/-/-/-/-/agent-test/plan",
	files: {
		[CATALOG]: {
			"doc-root.yml": [
				"title: Agent Test",
				"syntax: xml",
				"properties:",
				"  - id: Status",
				"    name: Статус",
				"    type: Enum",
				"    values: [Open, Done]",
				"  - id: Deadline",
				"    name: Срок",
				"    type: Date",
			].join("\n"),
			plan: { "_index.md": ARTICLE },
		},
	},
});

agentTest.afterEach(async ({ agentPage }) => {
	await uninstallAgentLlmRouteMock(agentPage);
});

agentTest(
	"filters an existing article view to children with a deadline and sorts by deadline",
	async ({ agentPage }) => {
		await installAgentLlmRouteMock(agentPage, [
			{ name: "read_catalog_item", args: { catalogName: "@system", itemPath: "@skills/views" } },
			{ name: "read_catalog_item", args: { catalogName: CATALOG, itemPath: "@properties" } },
			{ name: "read_catalog_item", args: { catalogName: CATALOG, itemPath: "plan/" } },
			{
				name: "replace_catalog_item",
				args: {
					catalogName: CATALOG,
					itemPath: "plan/",
					oldContent: VIEW,
					newContent: UPDATED_VIEW,
					replaceAll: false,
				},
			},
		]);

		await expect(agentPage.getByRole("heading", { name: "Примечания" })).toBeVisible();
		const readSavedArticle = () =>
			evaluateOnApp(
				agentPage,
				async (path) => {
					const app = await window.app!;
					return app.wm.current().getFileProvider().read(window.debug.intoPath(path));
				},
				`${CATALOG}/plan/_index.md`,
			);
		const originalArticle = await readSavedArticle();
		expect(originalArticle).toContain(VIEW);

		await openAgentChat(agentPage);
		const chat = agentPage.getByRole("dialog", { name: "AI agent", exact: true });
		const input = chat.getByRole("textbox");
		const userRequest = "Оставь в представлении только дочерние статьи со сроком и отсортируй их по сроку.";
		await input.fill(userRequest);
		const modelRequest = agentPage.waitForRequest(
			(request) => request.url().includes("/chat/completions") && Boolean(request.postDataJSON()?.tools?.length),
		);
		await input.press("Enter");
		expect((await modelRequest).postDataJSON().messages).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ role: "user", content: expect.stringContaining(userRequest) }),
			]),
		);
		await expect(chat.getByText("E2E mock scenario complete.")).toBeVisible();

		expect(await getFailedToolErrors(agentPage)).toEqual([]);
		const results = await getToolResults(agentPage);
		expect(results.map(({ name }) => name)).toEqual([
			"read_catalog_item",
			"read_catalog_item",
			"read_catalog_item",
			"replace_catalog_item",
		]);
		expect(JSON.parse(results[1]!.content).content).toContain("id: Deadline\n    name: Срок\n    type: Date");
		expect(JSON.parse(results[2]!.content).content).toContain(VIEW);
		await expect.poll(readSavedArticle).toBe(originalArticle.replace(VIEW, UPDATED_VIEW));
	},
);
