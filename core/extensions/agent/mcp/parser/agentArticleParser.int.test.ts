import { type CommandTree, createCommands } from "@app/commands";
import getApp from "@app/node/app";
import Context from "@app/test/TestContext";
import type Application from "@app/types/Application";
import type { Article } from "@core/FileStructue/Article/Article";
import UiLanguage from "@ext/localization/core/model/Language";
import getItemRef from "@ext/workspace/test/getItemRef";
import { AgentArticleParser } from "./agentArticleParser";
import type { MarkdownHeading } from "./markdownParser";

let app: Application;
let commands: CommandTree;

beforeAll(async () => {
	app = await getApp();
	commands = createCommands(app);
}, 60000);

const parseArticle = async (markdown: string) => {
	const ctx = new Context();
	const catalog = await app.wm.current().getCatalog("MarkdownCatalog", ctx);
	const itemRef = getItemRef(catalog, "category/emptyArticle.md");
	const item = catalog.findItemByItemRef<Article>(itemRef);
	jest.spyOn(item, "getContent").mockResolvedValue(markdown);

	const parser = await AgentArticleParser.open(app, ctx, commands, catalog, item);
	const context = await app.parserContextFactory.fromArticle(item, catalog, UiLanguage.ru);
	const { renderTree } = await app.parser.parse(markdown, context);
	const html = app.parser.getHtml(renderTree, context);
	const htmlIds = [...html.matchAll(/<h\d[^>]* id="([^"]+)"/g)].map((m) => m[1]);
	return { headings: await parser.getHeadingHierarchy(), html, htmlIds };
};

const flatten = (headings: MarkdownHeading[]): MarkdownHeading[] =>
	headings.flatMap((h) => [h, ...flatten(h.children)]);

describe("Agent heading ids", () => {
	test("match the anchors of the rendered article", async () => {
		const markdown = [
			"## SR-1.5.1. Импорт условий",
			"## **Шаг** 2 `code`",
			"## Итоги {#summary}",
			"## Итоги",
			"## Итоги",
			"## Итоги-1",
			"## Ещё итоги {#summary}",
			"## Параметр config_path",
			'## Нажми <kbd>Ctrl</kbd> {% icon code="check" /%}',
			"[include:./articleTest.md]",
			"```bash",
			"# Итоги",
			"```",
			"<!--",
			"## Закомментированная глава",
			"-->",
			"## [include:./articleTest.md]",
			"<pre>",
			"# Не глава",
			"</pre>",
			"[html]",
			"# Не глава",
			"[/html]",
			"## FAQ",
		].join("\n");
		const { headings, html, htmlIds } = await parseArticle(markdown);
		const ids = flatten(headings).map((h) => h.id);

		expect(ids).toEqual([
			"sr-1.5.1.-импорт-условий",
			"шаг-2-code",
			"summary",
			"итоги",
			"итоги-1",
			"итоги-1-1",
			"summary",
			"параметр-config_path",
			"нажми--",
			"faq",
		]);
		expect(htmlIds).toEqual(expect.arrayContaining(ids));
		expect(html).toMatch(/<div data-component="include"><Heading /);
	});

	test("include the headings inside every container", async () => {
		const markdown = [
			"## До",
			"",
			"<note>",
			"  ## В примечании",
			"",
			"  Текст",
			"</note>",
			"",
			"<tabs>",
			'  <tab name="A">',
			"    ## Во вкладке",
			"",
			"    Текст",
			"  </tab>",
			"</tabs>",
			"",
			'<note type="info" title="Снаружи">',
			"  <tabs>",
			'    <tab name="B">',
			"      ## Во вкладке в примечании",
			"",
			"      Текст",
			"    </tab>",
			"  </tabs>",
			"</note>",
			"",
			"<table>",
			"  <tr>",
			"    <td>",
			"      ## В ячейке",
			"",
			"      Текст",
			"    </td>",
			"  </tr>",
			"</table>",
			"",
			"## После",
		].join("\n");
		const { headings, htmlIds } = await parseArticle(markdown);
		const ids = flatten(headings).map((h) => h.id);

		expect(ids).toEqual(["до", "в-примечании", "во-вкладке", "во-вкладке-в-примечании", "в-ячейке", "после"]);
		expect(htmlIds).toEqual(expect.arrayContaining(ids));
	});
});
