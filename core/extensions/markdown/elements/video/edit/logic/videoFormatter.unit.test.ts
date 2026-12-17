import MarkdownFormatter from "@ext/markdown/core/edit/logic/Formatter/Formatter";
import { Syntax } from "@ext/markdown/core/edit/logic/Formatter/Formatters/typeFormats/model/Syntax";
import Parser from "@ext/markdown/core/Parser/Parser";
import TestContext from "@ext/markdown/core/Parser/ParserContext/TestContext";
import type { JSONContent } from "@tiptap/core";

const syntaxContext = (syntax: Syntax) => new TestContext(null, null, null, null, null, { syntax });

const read = async (markdown: string): Promise<JSONContent> => await new Parser().editParse(markdown);
const write = async (tree: JSONContent, syntax = Syntax.xml): Promise<string> =>
	await new MarkdownFormatter().render(tree, syntaxContext(syntax));

const video = (tree: JSONContent) => tree.content.find((node) => node.type === "video");

describe("video float attribute", () => {
	describe("in XML syntax", () => {
		test.each(["left", "right"] as const)("reads and writes float=%s", async (float) => {
			const tag = `<video path="./clip.mp4" title="Demo" float="${float}" />`;
			const tree = await read(tag);

			expect(video(tree).attrs).toMatchObject({ path: "./clip.mp4", title: "Demo", float });
			expect(await write(tree, Syntax.xml)).toBe(tag);
		});

		test("drops center float when writing", async () => {
			const tree = await read('<video path="./clip.mp4" title="Demo" float="center" />');

			expect(await write(tree, Syntax.xml)).toBe('<video path="./clip.mp4" title="Demo" />');
		});

		test("ignores an invalid float value", async () => {
			const tree = await read('<video path="./clip.mp4" title="Demo" float="bogus" />');

			expect(video(tree).attrs.float).toBeNull();
			expect(await write(tree, Syntax.xml)).toBe('<video path="./clip.mp4" title="Demo" />');
		});

		test("keeps an article without float unchanged", async () => {
			const tag = '<video path="./clip.mp4" title="Demo" />';
			const tree = await read(tag);

			expect(video(tree).attrs.float).toBeNull();
			expect(await write(tree, Syntax.xml)).toBe(tag);
		});
	});

	describe("in legacy syntax", () => {
		test("reads and writes float at the last positional slot", async () => {
			const tag = "[video:./clip.mp4:Demo:::::left]";
			const tree = await read(tag);

			expect(video(tree).attrs).toMatchObject({ path: "./clip.mp4", title: "Demo", cover: null, float: "left" });
			expect(await write(tree, Syntax.legacy)).toBe(tag);
		});

		test("preserves cover before float", async () => {
			const tag = "[video:./clip.mp4:Demo::::./clip.png:right]";
			const tree = await read(tag);

			expect(video(tree).attrs).toMatchObject({
				path: "./clip.mp4",
				title: "Demo",
				cover: "./clip.png",
				float: "right",
			});
			expect(await write(tree, Syntax.legacy)).toBe(tag);
		});

		test("drops center float and trailing colons", async () => {
			const tree = await read("[video:./clip.mp4:Demo:::::center]");

			expect(await write(tree, Syntax.legacy)).toBe("[video:./clip.mp4:Demo]");
		});
	});
});
