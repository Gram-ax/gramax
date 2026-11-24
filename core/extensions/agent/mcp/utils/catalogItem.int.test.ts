import { type CommandTree, createCommands } from "@app/commands";
import getApp from "@app/node/app";
import Context from "@app/test/TestContext";
import type Application from "@app/types/Application";
import type { Article } from "@core/FileStructue/Article/Article";
import getItemRef from "@ext/workspace/test/getItemRef";
import { AgentArticleParser } from "../parser";
import { updateCatalogItem } from "./catalogItem";

let app: Application;
let commands: CommandTree;

beforeAll(async () => {
	app = await getApp();
	commands = createCommands(app);
}, 60000);

afterEach(() => jest.restoreAllMocks());

const DIAGRAM = "flowchart TB\n  A --> B";

const mockDiagramFiles = () => {
	jest.spyOn(commands.article.resource.get, "do").mockResolvedValue({
		hashItem: { getContent: async () => DIAGRAM },
	} as never);
	const written = new Map<string, string>();
	jest.spyOn(commands.article.resource.set, "do").mockImplementation(async (args) => {
		const { src, data } = args;
		written.set(src.value, data.toString());
		return { path: src } as never;
	});
	return written;
};

const TAB_WITH_DIAGRAM = [
	"<tabs>",
	'  <tab name="A">',
	"    ## Схема",
	"",
	"    Текст",
	"",
	'    <mermaid path="./diagram.mermaid" />',
	"",
	"    ## Дальше",
	"",
	"    Хвост",
	"  </tab>",
	"</tabs>",
	"",
].join("\n");

const open = async (storedMarkdown: string) => {
	const ctx = new Context();
	const catalog = await app.wm.current().getCatalog("MarkdownCatalog", ctx);
	const item = catalog.findItemByItemRef<Article>(getItemRef(catalog, "category/emptyArticle.md"));
	jest.spyOn(item, "getContent").mockResolvedValue(storedMarkdown);
	const save = jest.spyOn(item, "updateContent").mockResolvedValue();
	jest.spyOn(item, "updateProps").mockResolvedValue(item);
	const parser = await AgentArticleParser.open(app, ctx, commands, catalog, item);
	const write = (agentMarkdown: string, headingId?: string) =>
		updateCatalogItem(app, ctx, catalog, item, parser, agentMarkdown, headingId);
	return { parser, save, write };
};

const write = async (storedMarkdown: string, agentMarkdown: string, headingId?: string) => {
	const article = await open(storedMarkdown);
	await article.write(agentMarkdown, headingId);
	return article.save;
};

const readStandardArticle = async () => {
	const catalog = await app.wm.current().getCatalog("MarkdownCatalog", new Context());
	return catalog.findArticleByItemRef(getItemRef(catalog, "category/standardArticle.md")).getContent();
};

describe("updateCatalogItem", () => {
	test("writes an article that has an image", async () => {
		const stored = "Старый текст\n\n![](./stend.png){width=100px height=100px}\n";
		const article = await open(stored);

		await article.write(`${await article.parser.getMarkdownForAgent()}\nНовый текст\n`);

		expect(article.save).toHaveBeenCalledWith(expect.stringContaining("Новый текст"));
	});

	test("writes an image into a tab", async () => {
		const stored = '<tabs>\n  <tab name="A">\n    Текст\n  </tab>\n</tabs>\n';
		const article = await open(stored);
		const markdown = await article.parser.getMarkdownForAgent();

		await article.write(
			markdown.replace("    Текст", "    Текст\n\n    ![](./stend.png){width=100px height=100px}"),
		);

		expect(article.save).toHaveBeenCalledWith(expect.stringContaining("stend.png"));
	});

	test("writes back the article of all elements without changing what the agent did not touch", async () => {
		mockDiagramFiles();
		const stored = [
			await readStandardArticle(),
			"## Элементы, которые агент видит иначе, чем они хранятся",
			"",
			"[Соседняя статья](./articleTest.md)",
			"",
			'Текст с <comment id="agent-roundtrip">якорем комментария</comment> внутри.',
			"",
			'<mermaid path="./diagram.mermaid" />',
			"",
		].join("\n");
		const article = await open(stored);

		await article.write(`${await article.parser.getMarkdownForAgent()}\nНовый абзац\n`);

		expect(article.save).toHaveBeenCalledWith(`${stored}\nНовый абзац\n`);
	});

	test("writes a mermaid diagram the agent added", async () => {
		const diagrams = mockDiagramFiles();

		const save = await write("Текст\n", `Текст\n\n<mermaid title="Схема">\n${DIAGRAM}\n</mermaid>\n`);

		expect(save).toHaveBeenCalledWith(expect.stringMatching(/<mermaid title="Схема" path="[^"]+\.mermaid" \/>/));
		expect([...diagrams.values()]).toEqual([DIAGRAM]);
	});

	test("lists the headings of a tab that has a mermaid diagram", async () => {
		mockDiagramFiles();
		const article = await open(TAB_WITH_DIAGRAM);

		const headings = await article.parser.getHeadingHierarchy();

		expect(headings.map((heading) => heading.id)).toEqual(["схема", "дальше"]);
	});

	test("writes back a tab with a mermaid diagram the agent did not touch", async () => {
		const diagrams = mockDiagramFiles();
		const article = await open(TAB_WITH_DIAGRAM);

		await article.write(`${await article.parser.getMarkdownForAgent()}\nНовый абзац\n`);

		expect(article.save).toHaveBeenCalledWith(`${TAB_WITH_DIAGRAM}\nНовый абзац\n`);
		expect([...diagrams.values()]).toEqual([DIAGRAM]);
	});

	test("writes the section the agent read from a tab with a mermaid diagram", async () => {
		const diagrams = mockDiagramFiles();
		const article = await open(TAB_WITH_DIAGRAM);
		const section = await article.parser.getMarkdownForHeading("схема");

		await article.write(section.replace("Текст", "Новый текст"), "схема");

		expect(article.save).toHaveBeenCalledWith(TAB_WITH_DIAGRAM.replace("    Текст", "    Новый текст"));
		expect([...diagrams.values()]).toEqual([DIAGRAM]);
	});

	test("writes a section flat into a tab", async () => {
		const stored = TAB_WITH_DIAGRAM.replace('\n    <mermaid path="./diagram.mermaid" />\n', "");

		const save = await write(stored, "## Схема\n\nНовый текст\n", "схема");

		expect(save).toHaveBeenCalledWith(stored.replace("    Текст", "    Новый текст"));
	});

	test("writes a section flat into a tab with a mermaid diagram", async () => {
		const diagrams = mockDiagramFiles();
		const article = await open(TAB_WITH_DIAGRAM);

		await article.write(
			`## Схема\n\nНовый текст\n\n<mermaid path="./diagram.mermaid">\n${DIAGRAM}\n</mermaid>\n`,
			"схема",
		);

		expect(article.save).toHaveBeenCalledWith(TAB_WITH_DIAGRAM.replace("    Текст", "    Новый текст"));
		expect([...diagrams.values()]).toEqual([DIAGRAM]);
	});
});
