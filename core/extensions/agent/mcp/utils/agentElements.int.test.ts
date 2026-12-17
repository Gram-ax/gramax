import { type CommandTree, createCommands } from "@app/commands";
import getApp from "@app/node/app";
import Context from "@app/test/TestContext";
import type Application from "@app/types/Application";
import type { Article } from "@core/FileStructue/Article/Article";
import UiLanguage from "@ext/localization/core/model/Language";
import { createPrivateParserContext } from "@ext/markdown/core/Parser/ParserContext/PrivateParserContext";
import getTagElementRenderModels from "@ext/markdown/core/render/logic/getRenderElements/getTagElementRenderModels";
import getItemRef from "@ext/workspace/test/getItemRef";
import { AgentArticleParser } from "../parser";
import { updateCatalogItem } from "./catalogItem";

let app: Application;
let commands: CommandTree;

jest.mock("../../core/agentMode", () => ({ getAgentMode: () => "full" }));

beforeAll(async () => {
	app = await getApp();
	commands = createCommands(app);
}, 60000);

afterEach(() => jest.restoreAllMocks());

const ELEMENTS: Record<string, string> = {
	link: "[Соседняя статья](./articleTest.md) и [сайт](https://gram.ax/)",
	image: "![Схема](./sample-image.png){width=720px height=217px}",
	inlineFormatting: "**жирный**, *курсив*, ~~зачёркнутый~~ и `код`",
	hardBreak: "Первая строка\\\nвторая строка",
	list: "- пункт\n  - вложенный пункт\n\n1. шаг\n2. шаг",
	markdownTable: "| A | B |\n| --- | --- |\n| 1 | 2 |",
	fence: "```bash\n# не заголовок\nls -la\n```",
	hr: "---",
	htmlComment: "<!--\n## Закомментированная глава\n-->",
	formula: "Формула $E = mc^2$ в тексте",
	note: '<note type="info" title="Информация">\n  Текст примечания\n</note>',
	alert: '<alert type="info" title="Важно">\n  Текст предупреждения\n</alert>',
	tabs: '<tabs>\n  <tab name="Первый">\n    Текст вкладки\n  </tab>\n  <tab name="Второй">\n    Ещё текст\n  </tab>\n</tabs>',
	table: "<table>\n  <tr>\n    <td>Ячейка</td>\n    <td>\n      Абзац ячейки\n\n      Второй абзац\n    </td>\n  </tr>\n</table>",
	gallery: '<gallery view="carousel" title="Галерея">\n  ![](./a.png)\n\n  ![](./b.png)\n</gallery>',
	cut: 'Текст <cut text="Подробнее">скрытый текст</cut>',
	html: "<html>\n<p>Текст</p>\n</html>",
	inlineHtmlTag: "Текст <span>внутри</span> абзаца",
	blockHtmlTag: "<div>\n  Текст в блоке\n</div>",
	view: '<view defs="hierarchy=none" display="List" />',
	video: '<video path="https://rutube.ru/video/abc/" />',
	icon: 'Иконка <icon code="sparkles" />',
	cmd: 'Кнопка <cmd text="Сохранить" icon="upload" />',
	kbd: 'Клавиши <kbd text="Ctrl+S" />',
	alfa: "Метка <alfa />",
	beta: "Метка <beta />",
	highlight: 'Текст <highlight color="yellow">выделен</highlight>',
	color: 'Текст <color color="#E5484D">красный</color>',
	br: "Строка <br /> вторая",
	comment: 'Текст с <comment id="c1">якорем комментария</comment> внутри',
	blockComment: '<comment id="c1">\n  Абзац под комментарием\n</comment>',
	mermaid: '<mermaid path="./diagram.mermaid" />',
	mermaidFence: "```mermaid\nflowchart TB\n  A --> B\n```",
	drawio: '<drawio path="./diagram.svg" title="Схема" />',
	"plant-uml": '<plant-uml path="./diagram.puml" />',
	bpmn: '<bpmn path="./diagram.bpmn" />',
	openapi: '<openapi src="./api.yaml" />',
	"db-diagram": '<db-diagram path="./schema.yaml" />',
	"db-table": '<db-table name="users" path="./schema.yaml" />',
	"img-h": '<img-h imageFirst="./a.png" imageSecond="./b.png" />',
	"img-v": '<img-v imageFirst="./a.png" imageSecond="./b.png" />',
	include: "[include:./articleTest.md]",
	fragment: '<fragment id="f1" />',
	snippet: '<snippet id="f1" />',
	"fragment-link": '<fragment-link id="f1">ссылка на фрагмент</fragment-link>',
	"snippet-link": '<snippet-link id="f1">ссылка на фрагмент</snippet-link>',
	term: 'Термин <term code="api" />',
	see: '<see link="./articleTest.md" name="Соседняя статья" />',
	who: 'Автор <who text="Иван" />',
	when: 'Дата <when text="вчера" />',
	issue: '<issue id="GX-1" />',
	module: '<module id="m1" />',
	question:
		'<question id="q1" type="one">\n  Вопрос?\n\n  <questionAnswer answerId="a1" correct="true">\n    Да\n  </questionAnswer>\n  <questionAnswer answerId="a2">\n    Нет\n  </questionAnswer>\n</question>',
	matrixQuestion:
		'<question id="q2" type="matrix">\n  Оцените\n\n  <questionColumn columnId="no">\n    Нет\n  </questionColumn>\n  <questionColumn columnId="yes">\n    Да\n  </questionColumn>\n  <questionAnswer answerId="r1" correct="yes">\n    Понятно\n  </questionAnswer>\n</question>',
	scenario:
		'<scenario title="Сценарий">\n  <step id="s1" title="Начало">\n    Текст шага\n\n    <choice to="s2" text="Дальше" />\n  </step>\n  <step id="s2" title="Конец">\n    Финал\n  </step>\n</scenario>',
	"block-field": '<block-field bind="name" placeholder="Имя">\n  Значение\n</block-field>',
	"block-property": '<block-property bind="x">\n  Текст\n\n  - пункт\n</block-property>',
	"inline-property": 'Статус: <inline-property bind="status" />',
	"source-comment": 'Текст <source-comment hex="abc" />',
};

const PARTS_OF_OTHER_ELEMENTS = new Set([
	"tab",
	"tr",
	"td",
	"col",
	"colgroup",
	"questionAnswer",
	"questionColumn",
	"step",
	"choice",
	"property",
	"answer",
	"error",
	"unsupported",
	"selfClosingHtmlTag",
	"blockWithInlineHtmlTag",
	"inlineHtmlTagComponent",
	"blockHtmlTagComponent",
]);

const PLACEMENTS: Record<string, (element: string) => string> = {
	"at the top level": (element) => element,
	"inside a tab": (element) =>
		`<tabs>\n  <tab name="A">\n${element
			.split("\n")
			.map((line) => (line ? `    ${line}` : line))
			.join("\n")}\n  </tab>\n</tabs>`,
};

const articleWith = (element: string) => ["## Перед", "", "Текст", "", element, "", "## После", "", "Хвост"].join("\n");

const mockLinkedFiles = (catalog: Awaited<ReturnType<typeof openCatalog>>) => {
	jest.spyOn(commands.article.resource.get, "do").mockResolvedValue({
		hashItem: { getContent: async () => "flowchart TB\n  A --> B" },
	} as never);
	jest.spyOn(commands.article.resource.set, "do").mockImplementation(async (args) => ({ path: args.src }) as never);
	jest.spyOn(catalog.customProviders.commentProvider, "getComments").mockResolvedValue({});
	jest.spyOn(catalog.customProviders.commentProvider, "getComment").mockResolvedValue({
		comment: {
			dateTime: "2026-01-01T00:00:00.000Z",
			user: { mail: "author@mail", name: "Автор" },
			content: [{ type: "paragraph", content: [{ type: "text", text: "Сообщение комментария" }] }],
		},
		answers: [],
	});
};

const openCatalog = () => app.wm.current().getCatalog("MarkdownCatalog", new Context());

const open = async (storedMarkdown: string) => {
	const ctx = new Context();
	const catalog = await openCatalog();
	mockLinkedFiles(catalog);
	const item = catalog.findItemByItemRef<Article>(getItemRef(catalog, "category/emptyArticle.md"));
	jest.spyOn(item, "getContent").mockResolvedValue(storedMarkdown);
	const save = jest.spyOn(item, "updateContent").mockResolvedValue();
	jest.spyOn(item, "updateProps").mockResolvedValue(item);
	const parser = await AgentArticleParser.open(app, ctx, commands, catalog, item);
	const write = (agentMarkdown: string, headingId?: string) =>
		updateCatalogItem(app, ctx, catalog, item, parser, agentMarkdown, headingId);
	return { parser, save, write };
};

describe("Agent reads and edits an article", () => {
	const cases = Object.entries(ELEMENTS).flatMap(([name, element]) =>
		Object.entries(PLACEMENTS).map(([placement, place]) => [name, placement, `${place(articleWith(element))}\n`]),
	);

	test.each(cases)("with %s %s", async (_name, _placement, stored) => {
		const read = await open(stored);
		const headings = await read.parser.getHeadingHierarchy();
		expect(headings.map((heading) => heading.id)).toEqual(["перед", "после"]);

		const whole = await open(stored);
		await whole.write(`${await whole.parser.getMarkdownForAgent()}\nНовый абзац\n`);
		expect(whole.save).toHaveBeenCalledWith(`${stored}\nНовый абзац\n`);

		const section = await open(stored);
		const before = await section.parser.getMarkdownForHeading("перед");
		await section.write(before.replace("Текст", "Новый текст"), "перед");
		expect(section.save).toHaveBeenCalledWith(stored.replace("Текст", "Новый текст"));
	});

	test("covers every element the parser supports", async () => {
		const catalog = await openCatalog();
		const item = catalog.findItemByItemRef<Article>(getItemRef(catalog, "category/emptyArticle.md"));
		const context = await app.parserContextFactory.fromArticle(item, catalog, UiLanguage.ru);
		const supported = Object.keys(getTagElementRenderModels(createPrivateParserContext(context)));

		const uncovered = supported.filter((tag) => !(tag in ELEMENTS) && !PARTS_OF_OTHER_ELEMENTS.has(tag));

		expect(uncovered).toEqual([]);
	});
});
