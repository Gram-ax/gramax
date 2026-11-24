import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { AgentEvent } from "@ext/agent/core/events";
import { expect, type Page } from "@playwright/test";
import { evaluateOnApp } from "@utils/app";
import { agentTest, agentTestOptions, openAgentChat } from "./agent.fixture";
import { getArticleContent } from "./mocks/catalogAssertions";
import { installAgentLlmRouteMock, type PlannedCall, uninstallAgentLlmRouteMock } from "./mocks/llmRouteMock";

const CATALOG = "agent-test";
const ARTICLE = "rich-article.md";
const DIAGRAM_FILE = "rich-article.mermaid";
const DIAGRAM = "flowchart TB\n  A --> B";
const IMAGE_BYTES = Array.from(
	readFileSync(fileURLToPath(new URL("../../editor/content-block/data/img.png", import.meta.url))),
);

const BODY = [
	"Вступление со ссылкой на [тестовую статью](./test-article.md).",
	"",
	"![](./picture.png){width=10px height=10px}",
	"",
	'<note type="info" title="Справка">',
	"  ## В примечании",
	"",
	"  Текст примечания",
	"</note>",
	"",
	"<tabs>",
	'  <tab name="Схема">',
	"    ## Схема",
	"",
	"    Текст",
	"",
	`    <mermaid path="./${DIAGRAM_FILE}" />`,
	"",
	"    ## Дальше",
	"",
	"    Хвост",
	"  </tab>",
	"</tabs>",
	"",
].join("\n");

agentTest.use({
	...agentTestOptions,
	files: {
		[CATALOG]: {
			...agentTestOptions.files[CATALOG],
			[ARTICLE]: `---\ntitle: Rich Article\n---\n\n${BODY}`,
			[DIAGRAM_FILE]: DIAGRAM,
			"picture.png": IMAGE_BYTES,
		},
	},
});

type ToolResult = Extract<AgentEvent, { type: "tool_result" }>;

const getToolResults = (page: Page): Promise<ToolResult[]> =>
	page.evaluate(async () => {
		const commands = await window.debug.commands();
		const { sessions } = await commands.agent.session.list.do({});
		const events = sessions.at(-1)?.events ?? [];
		return events.filter((event): event is ToolResult => event.type === "tool_result");
	});

const readDiagram = (page: Page): Promise<string> =>
	evaluateOnApp(
		page,
		async (path) => {
			const app = await window.app!;
			return app.wm.current().getFileProvider().read(window.debug.intoPath(path));
		},
		`${CATALOG}/${DIAGRAM_FILE}`,
	);

const contentOf = (result: ToolResult): string => (JSON.parse(result.content ?? "{}") as { content: string }).content;

const runAgentTurn = async (page: Page, calls: PlannedCall[], turn: number): Promise<ToolResult[]> => {
	const before = (await getToolResults(page)).length;
	await installAgentLlmRouteMock(page, calls);
	const chat = page.getByRole("dialog", { name: "AI agent", exact: true });
	const input = chat.getByRole("textbox");
	await input.fill(`turn ${turn}`);
	await input.press("Enter");
	await expect(chat.getByText("E2E mock scenario complete.")).toHaveCount(turn);
	await uninstallAgentLlmRouteMock(page);

	const results = (await getToolResults(page)).slice(before);
	const failed = results.filter((result) => result.isError).map((r) => `${r.name}: ${r.contentPreview}`);
	expect(failed, "failed tools").toEqual([]);
	expect(results.map((result) => result.name)).toEqual(calls.map((call) => call.name));
	return results;
};

agentTest(
	"edits an article with a link, an image, a note and a diagram in a tab without breaking it",
	async ({ agentPage }) => {
		await expect(agentPage.getByTestId("article-scroll-container")).toBeVisible();
		await openAgentChat(agentPage);

		const [headings, article, section] = await runAgentTurn(
			agentPage,
			[
				{ name: "get_catalog_item_headings", args: { catalogName: CATALOG, itemPath: ARTICLE } },
				{ name: "read_catalog_item", args: { catalogName: CATALOG, itemPath: ARTICLE } },
				{ name: "read_catalog_item", args: { catalogName: CATALOG, itemPath: ARTICLE, headingId: "схема" } },
			],
			1,
		);

		const { headings: tree } = JSON.parse(headings!.content ?? "{}") as { headings: string };
		expect(tree.split("\n")).toEqual(['"В примечании" [в-примечании]', '"Схема" [схема]', '"Дальше" [дальше]']);
		expect(contentOf(article!)).toContain("    flowchart TB\n      A --> B\n    </mermaid>");

		await runAgentTurn(
			agentPage,
			[
				{
					name: "write_catalog_item",
					args: { catalogName: CATALOG, itemPath: ARTICLE, content: `${contentOf(article!)}\nНовый абзац\n` },
				},
				{
					name: "write_catalog_item",
					args: {
						catalogName: CATALOG,
						itemPath: ARTICLE,
						headingId: "схема",
						content: contentOf(section!).replace("Текст", "Новый текст"),
					},
				},
				{
					name: "replace_catalog_item",
					args: {
						catalogName: CATALOG,
						itemPath: ARTICLE,
						oldContent: "Хвост",
						newContent: "Новый хвост",
						replaceAll: false,
					},
				},
			],
			2,
		);

		const expected = `${BODY.trimEnd().replace("    Текст", "    Новый текст").replace("Хвост", "Новый хвост")}\nНовый абзац`;
		await expect.poll(async () => (await getArticleContent(agentPage, CATALOG, ARTICLE))?.trimEnd()).toBe(expected);
		expect(await readDiagram(agentPage)).toBe(DIAGRAM);
	},
);
