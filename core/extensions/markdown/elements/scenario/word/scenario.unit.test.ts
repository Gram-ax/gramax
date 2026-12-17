import { scenarioWordLayout } from "@ext/markdown/elements/scenario/word/scenario";
import { generateBookmarkName } from "@ext/wordExport/generateBookmarkName";
import { getExportedKeys } from "@ext/wordExport/layouts";
import MarkdownElementsFilter from "@ext/wordExport/MarkdownElementsFilter";
import type { WordSerializerState } from "@ext/wordExport/WordExportState";

const paragraph = (text: string) => ({ type: "p", attrs: {}, content: [{ type: "text", text }] });
const step = (id: string, title: string, choices: { text: string; to: string }[]) => ({
	type: "step",
	attrs: { id, title, choices },
	content: [paragraph(`text of ${id}`)],
});

const scenario = {
	type: "scenario",
	attrs: {},
	content: [
		step("start", "Start", [
			{ text: "Lost", to: "lost" },
			{ text: "Ask", to: "ask" },
			{ text: "Nowhere", to: "" },
		]),
		step("lost", "Lost", []),
		step("ask", "Ask again", [{ text: "Lost", to: "lost" }]),
	],
};

const context = { order: "1", articleName: "Article" } as never;

describe("Scenario in DOCX", () => {
	test("Every step goes in the order of the choices, its blocks rendered as any other, its choices linked to their steps", async () => {
		const rendered: string[] = [];
		const state = {
			renderBlock: async (block: { content: { text: string }[] }) => {
				rendered.push(block.content[0].text);
				return [{ block: block.content[0].text }];
			},
		} as unknown as WordSerializerState;

		const result = await scenarioWordLayout({
			state,
			tag: scenario as never,
			addOptions: {},
			wordRenderContext: context,
		});
		expect(rendered).toEqual(["text of start", "text of ask", "text of lost"]);

		const json = JSON.stringify(result);
		// The step id alone, as a heading anchor, so that a link `article#lost` lands on the step
		const bookmark = (id: string) => generateBookmarkName("1", "Article", id);
		expect(json.indexOf('"Start"')).toBeLessThan(json.indexOf('"Ask again"'));
		expect(json.indexOf('"Ask again"')).toBeLessThan(json.lastIndexOf('"Lost"'));
		expect(json).toContain(bookmark("lost"));
		expect(json).toContain(bookmark("ask"));
		expect(json).not.toContain("Nowhere");
		// 3 titles + 3 blocks + 3 choices that lead to a step
		expect(result).toHaveLength(9);
	});

	test("A step with a repeated id or without one is exported once, with its own blocks", async () => {
		const rendered: string[] = [];
		const state = {
			renderBlock: async (block: { content: { text: string }[] }) => {
				rendered.push(block.content[0].text);
				return [];
			},
		} as unknown as WordSerializerState;
		const withText = (node: ReturnType<typeof step>, text: string) => ({ ...node, content: [paragraph(text)] });
		await scenarioWordLayout({
			state,
			tag: {
				...scenario,
				content: [
					step("start", "Start", [{ text: "Lost", to: "lost" }]),
					withText(step("lost", "Lost", []), "first lost"),
					withText(step("lost", "Lost again", []), "second lost"),
					withText(step("", "No id", []), "no id"),
				],
			} as never,
			addOptions: {},
			wordRenderContext: context,
		});
		expect(rendered).toEqual(["text of start", "first lost", "second lost", "no id"]);
	});

	test("Export does not report a scenario or its steps as unsupported", () => {
		const filter = new MarkdownElementsFilter(getExportedKeys());
		const unsupported = filter.getUnsupportedElements({ type: "article", attrs: {}, content: [scenario] });
		expect([...unsupported.keys()]).toEqual([]);
	});
});
