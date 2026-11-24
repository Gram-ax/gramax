import getApp from "@app/node/app";
import Context from "@app/test/TestContext";
import MarkdownFormatter from "@ext/markdown/core/edit/logic/Formatter/Formatter";
import { Syntax } from "@ext/markdown/core/edit/logic/Formatter/Formatters/typeFormats/model/Syntax";
import TestContext from "@ext/markdown/core/Parser/ParserContext/TestContext";
import getItemRef from "@ext/workspace/test/getItemRef";
import type { JSONContent } from "@tiptap/core";

const contextFor = (syntax: Syntax) =>
	class extends TestContext {
		getProp(propName: string) {
			return propName === "syntax" ? syntax : super.getProp(propName);
		}
	};

const parse = async (markdown: string, syntax = Syntax.xml) => {
	const app = await getApp();
	const catalog = await app.wm.current().getCatalog("MarkdownCatalog", new Context());
	const itemRef = getItemRef(catalog, "category/emptyArticle.md");
	const fp = app.wm.current().getFileProvider();
	const SyntaxContext = contextFor(syntax);
	const context = new SyntaxContext(itemRef, catalog, fp, app.parser, app.formatter);
	const { editTree, renderTree, parsedContext } = await app.parser.parse(markdown, context);
	const resources = () => parsedContext.getResourceManager().resources.map((path) => path.value);
	return { editTree, renderTree, resources, format: () => new MarkdownFormatter().render(editTree, context) };
};

const video = (editTree: JSONContent) => editTree.content.find((node) => node.type === "video");

describe("a catalog video's frame size", () => {
	test("an article without one reads and writes as before", async () => {
		const plain = '<video path="./clip.mp4" title="Demo" />';
		const { editTree, format } = await parse(plain);

		expect(video(editTree).attrs).toMatchObject({ width: null, height: null, cover: null });
		expect((await format()).trim()).toBe(plain);
	});

	describe("in the legacy tag", () => {
		test("keeps a scale the block was resized to", async () => {
			const { editTree, format } = await parse("[video:./clip.mp4:Demo:640px:720px:1280px]", Syntax.legacy);

			expect(video(editTree).attrs).toMatchObject({ scale: "640px", width: "720px", height: "1280px" });
			expect((await format()).trim()).toBe("[video:./clip.mp4:Demo:640px:720px:1280px]");
		});

		test("an article without one reads and writes as before", async () => {
			const { editTree, format } = await parse("[video:./clip.mp4:Demo]", Syntax.legacy);

			expect(video(editTree).attrs).toMatchObject({ width: null, height: null, cover: null });
			expect((await format()).trim()).toBe("[video:./clip.mp4:Demo]");
		});
	});
});

describe("a catalog video's cover", () => {
	test("reads and writes after the other attributes", async () => {
		const tag = '<video path="./clip.mp4" title="Demo" cover="./clip.png" />';
		const { editTree, format } = await parse(tag);

		expect(video(editTree).attrs).toMatchObject({ path: "./clip.mp4", cover: "./clip.png" });
		expect((await format()).trim()).toBe(tag);
	});

	test("is a resource of the article in both trees", async () => {
		const { renderTree, resources } = await parse('<video path="./clip.mp4" cover="./clip.png" />');

		expect(resources()).toEqual(expect.arrayContaining(["./clip.mp4", "./clip.png"]));
		expect(JSON.stringify(renderTree)).toContain('"cover":"./clip.png"');
	});

	test("goes last in the legacy tag, after the values it skips", async () => {
		const tag = "[video:./clip.mp4:Demo::::./clip.png]";
		const { editTree, format } = await parse(tag, Syntax.legacy);

		expect(video(editTree).attrs).toMatchObject({ title: "Demo", scale: null, cover: "./clip.png" });
		expect((await format()).trim()).toBe(tag);
	});
});
