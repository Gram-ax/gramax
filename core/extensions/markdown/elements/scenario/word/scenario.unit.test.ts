/* biome-ignore-all lint/style/useNamingConvention: $$mdtype is how the render tree marks a tag */
import { scenarioWordLayout } from "@ext/markdown/elements/scenario/word/scenario";
import { generateBookmarkName } from "@ext/wordExport/generateBookmarkName";
import { getExportedKeys } from "@ext/wordExport/layouts";
import MarkdownElementsFilter from "@ext/wordExport/MarkdownElementsFilter";
import type { WordSerializerState } from "@ext/wordExport/WordExportState";

// The export walks the render tree: tags with a name, attributes and children.
const paragraph = (text: string) => ({ $$mdtype: "Tag", name: "p", attributes: {}, children: [text] });
const step = (id: string, title: string, choices: { text: string; to: string }[]) => ({
	$$mdtype: "Tag",
	name: "step",
	attributes: { id, title, choices },
	children: [paragraph(`text of ${id}`)],
});

const scenario = {
	$$mdtype: "Tag",
	name: "scenario",
	attributes: {},
	children: [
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
			renderBlock: async (block: { children: string[] }) => {
				rendered.push(block.children[0]);
				return [{ block: block.children[0] }];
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
			renderBlock: async (block: { children: string[] }) => {
				rendered.push(block.children[0]);
				return [];
			},
		} as unknown as WordSerializerState;
		const withText = (node: ReturnType<typeof step>, text: string) => ({ ...node, children: [paragraph(text)] });
		await scenarioWordLayout({
			state,
			tag: {
				...scenario,
				children: [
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
		const unsupported = filter.getUnsupportedElements({
			$$mdtype: "Tag",
			name: "article",
			attributes: {},
			children: [scenario],
		} as never);
		expect([...unsupported.keys()]).toEqual([]);
	});
});
