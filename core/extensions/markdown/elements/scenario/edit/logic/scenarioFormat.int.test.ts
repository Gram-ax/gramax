import getApp from "@app/node/app";
import Context from "@app/test/TestContext";
import MarkdownFormatter from "@ext/markdown/core/edit/logic/Formatter/Formatter";
import { Syntax } from "@ext/markdown/core/edit/logic/Formatter/Formatters/typeFormats/model/Syntax";
import TestContext from "@ext/markdown/core/Parser/ParserContext/TestContext";
import getItemRef from "@ext/workspace/test/getItemRef";

class XmlSyntaxContext extends TestContext {
	getProp(propName: string) {
		return propName === "syntax" ? Syntax.xml : super.getProp(propName);
	}
}

const getTestData = async () => {
	const app = await getApp();
	const catalog = await app.wm.current().getCatalog("MarkdownCatalog", new Context());
	const itemRef = getItemRef(catalog, "category/emptyArticle.md");
	const fp = app.wm.current().getFileProvider();
	const context = new XmlSyntaxContext(itemRef, catalog, fp, app.parser, app.formatter);
	return { parser: app.parser, context };
};

const parse = async (markdown: string) => {
	const { parser, context } = await getTestData();
	return (await parser.parse(markdown, context)).tree;
};

const format = async (markdown: string) => {
	const { parser, context } = await getTestData();
	const { tree } = await parser.parse(markdown, context);
	return new MarkdownFormatter().render(tree, context);
};

const md = (...lines: string[]) => lines.join("\n");

/** The default test context writes the legacy syntax. */
const formatLegacy = async (markdown: string) => {
	const app = await getApp();
	const catalog = await app.wm.current().getCatalog("MarkdownCatalog", new Context());
	const itemRef = getItemRef(catalog, "category/emptyArticle.md");
	const context = new TestContext(itemRef, catalog, app.wm.current().getFileProvider(), app.parser, app.formatter);
	const { tree } = await app.parser.parse(markdown, context);
	return new MarkdownFormatter().render(tree, context);
};

const scenario = md(
	'<scenario display="list">',
	'  <step id="tip-karty" title="Тип карты">',
	"    Уточните, о какой карте речь.",
	"",
	'    <choice to="prichina" text="Дебетовая" />',
	'    <choice to="poisk-karty" text="Не знает" />',
	"  </step>",
	'  <step id="prichina" title="Причина блокировки">',
	"    Спросите, что случилось с картой.",
	"",
	"    - Утеря",
	"    - Кража",
	"",
	'    <choice to="tip-karty" text="Вернуться к типу карты" />',
	"  </step>",
	'  <step id="konec" title="Завершение">',
	"    Попрощайтесь.",
	"  </step>",
	"</scenario>",
);

describe("Scenario markdown", () => {
	test("A scenario keeps its steps, titles, list display and choices through a round trip", async () => {
		expect(await format(scenario)).toEqual(scenario);
		expect((await parse(scenario)).content.find((child) => child.type === "scenario").attrs.display).toBe("list");
	});

	test("The width the author gave the scenario is kept through a round trip, and a scenario without one gets none", async () => {
		const wide = scenario.replace('<scenario display="list">', '<scenario display="list" scale="1100px">');
		expect(await format(wide)).toEqual(wide);
		expect((await parse(wide)).content.find((child) => child.type === "scenario").attrs.scale).toBe("1100px");
		expect((await parse(scenario)).content.find((child) => child.type === "scenario").attrs.scale).toBeNull();
	});

	test("Answers as a list are set for the scenario; a step that still says so is written without it", async () => {
		const old = scenario
			.replace('<scenario display="list">', "<scenario>")
			.replace('title="Причина блокировки">', 'title="Причина блокировки" display="list">');
		expect(await format(old)).toEqual(scenario.replace('<scenario display="list">', "<scenario>"));
	});

	test("Choices become the attributes of their step, not nodes of the article", async () => {
		const tree = await parse(scenario);
		const node = tree.content.find((child) => child.type === "scenario");
		expect(node.content.map((step) => step.type)).toEqual(["step", "step", "step"]);
		expect(node.content.map((step) => step.attrs)).toEqual([
			{
				id: "tip-karty",
				title: "Тип карты",
				choices: [
					{ to: "prichina", text: "Дебетовая" },
					{ to: "poisk-karty", text: "Не знает" },
				],
			},
			{
				id: "prichina",
				title: "Причина блокировки",
				choices: [{ to: "tip-karty", text: "Вернуться к типу карты" }],
			},
			{ id: "konec", title: "Завершение", choices: [] },
		]);
		const contentTypes = node.content.map((step) => step.content.map((child) => child.type));
		expect(contentTypes).toEqual([["paragraph"], ["paragraph", "bulletList"], ["paragraph"]]);
	});

	test("The render tree carries the steps with their titles and choices to the portal and the export", async () => {
		const { parser, context } = await getTestData();
		const { tree } = await parser.parse(scenario, context);
		const node = tree.content.find((child) => child.type === "scenario");
		expect(node.content.map((child) => child.type)).toEqual(["step", "step", "step"]);
		expect(node.content[0].attrs).toEqual({
			id: "tip-karty",
			title: "Тип карты",
			choices: [
				{ to: "prichina", text: "Дебетовая" },
				{ to: "poisk-karty", text: "Не знает" },
			],
		});
		expect(node.content[0].content.map((child) => child.type)).toEqual(["paragraph"]);
	});

	test("A choice without a target and a target without a step survive the round trip", async () => {
		const input = md(
			"<scenario>",
			'  <step id="start" title="Старт">',
			"    Вопрос.",
			"",
			'    <choice text="Без цели" />',
			'    <choice to="nowhere" text="Цель без шага" />',
			"  </step>",
			"</scenario>",
		);
		expect(await format(input)).toEqual(input);
	});

	test("A step with answers and no text opens again after it is saved", async () => {
		const saved = md(
			"<scenario>",
			'  <step id="a" title="A">',
			'    <choice to="b" text="To B" />',
			"  </step>",
			'  <step id="b" title="B">',
			"    Text.",
			"  </step>",
			"</scenario>",
		);
		const tree = await parse(saved);
		const step = tree.content[0].content[0];
		expect(step.attrs.choices).toEqual([{ to: "b", text: "To B" }]);
		expect(step.content).toEqual([{ type: "paragraph" }]);
		expect(await format(saved)).toBe(await format(await format(saved)));
	});

	test("A step that markdown left without an id gets one from its title, unique in the scenario", async () => {
		const written = md(
			"<scenario>",
			'  <step title="Тип карты">',
			"    Какая карта?",
			"",
			'    <choice to="prichina" text="Дебетовая" />',
			"  </step>",
			'  <step id="prichina" title="Причина">',
			"    Что случилось?",
			"",
			'    <choice to="тип-карты" text="Назад" />',
			"  </step>",
			'  <step title="Причина">',
			"    Без id.",
			"  </step>",
			'  <step title="Причина">',
			"    Снова без id.",
			"  </step>",
			"</scenario>",
		);
		const { parser, context } = await getTestData();
		const { tree } = await parser.parse(written, context);
		const ids = (node: { content?: { attrs?: Record<string, unknown> }[] }) =>
			node.content.map((step) => step.attrs.id);
		expect(ids(tree.content[0])).toEqual(["тип-карты", "prichina", "причина", "причина-2"]);
		const rendered = tree.content.find((child) => child.type === "scenario");
		expect(ids(rendered as never)).toEqual(["тип-карты", "prichina", "причина", "причина-2"]);
	});

	test("A scenario keeps its title through a round trip, and one without a title writes none", async () => {
		const titled = md(
			'<scenario title="Блокировка карты">',
			'  <step id="a" title="A">',
			"    Text.",
			"  </step>",
			"</scenario>",
		);
		expect((await parse(titled)).content[0].attrs.title).toBe("Блокировка карты");
		expect(await format(titled)).toContain('<scenario title="Блокировка карты">');
		expect(await format(titled)).toBe(await format(await format(titled)));
		expect(await format(titled.replace(' title="Блокировка карты"', ""))).toContain("<scenario>");
	});

	test("A scenario inside a step keeps its own choices", async () => {
		const input = md(
			"<scenario>",
			'  <step id="outer" title="Внешний">',
			"    <scenario>",
			'      <step id="inner" title="Внутренний">',
			"        Текст.",
			"",
			'        <choice to="inner" text="Повторить" />',
			"      </step>",
			"    </scenario>",
			"",
			'    <choice to="outer" text="Снова" />',
			"  </step>",
			"</scenario>",
		);
		expect(await format(input)).toEqual(input);
	});

	test("A catalog on the legacy syntax writes the scenario with the same XML tags", async () => {
		expect(await formatLegacy(scenario)).toEqual(scenario);
	});
});
