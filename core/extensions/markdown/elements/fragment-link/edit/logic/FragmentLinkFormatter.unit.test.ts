import Path from "@core/FileProvider/Path/Path";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import ArticleScopes from "@ext/articleProvider/logic/ArticleScopes";
import MarkdownFormatter from "@ext/markdown/core/edit/logic/Formatter/Formatter";
import { Syntax } from "@ext/markdown/core/edit/logic/Formatter/Formatters/typeFormats/model/Syntax";
import MarkdownParser from "@ext/markdown/core/Parser/Parser";
import TestContext from "@ext/markdown/core/Parser/ParserContext/TestContext";
import FragmentLink from "@ext/markdown/elements/fragment-link/edit/model/fragmentLink";
import Paragraph from "@ext/markdown/elements/paragraph/edit/model/paragraph";
import { Editor, type JSONContent } from "@tiptap/core";
import Document from "@tiptap/extension-document";
import Text from "@tiptap/extension-text";

const parser = new MarkdownParser();
const formatter = new MarkdownFormatter();

const articlePath = new Path("catalog/article.md");
const catalog = {
	basePath: new Path("catalog"),
	articleScopes: new ArticleScopes(),
	customProviders: {
		fragmentProvider: { getArticle: () => undefined },
	},
	findArticleByItemRef: () => ({ ref: { path: articlePath } }),
} as unknown as ReadonlyCatalog;

class SyntaxContext extends TestContext {
	constructor(private readonly _syntax: Syntax) {
		super({ path: articlePath, storageId: "" }, catalog, null, parser, formatter);
	}

	override getProp(name?: string) {
		return name === "syntax" ? this._syntax : {};
	}
}

const save = (tree: JSONContent, syntax: Syntax) => formatter.render(tree, new SyntaxContext(syntax));
const openAndSave = async (markdown: string, syntax: Syntax) => {
	const { tree } = await parser.parse(markdown, new SyntaxContext(syntax));
	return save(tree, syntax);
};

const scopeFragmentLink: JSONContent = {
	type: "doc",
	content: [
		{
			type: "paragraph",
			content: [
				{
					type: "text",
					text: "term",
					marks: [{ type: "fragment-link", attrs: { id: "qqqq", type: "workspace", branch: "master" } }],
				},
			],
		},
	],
};

describe.each([Syntax.xml, Syntax.github])("<fragment-link> in %s", (syntax) => {
	test.each([
		["a catalog fragment link", '<fragment-link id="bPv60">term</fragment-link>'],
		[
			"a workspace fragment link with an unknown attribute",
			'<fragment-link id="x" type="workspace" branch="master" foo="1">term</fragment-link>',
		],
		[
			"attributes in an unusual order",
			'<fragment-link foo="1" branch="master" id="x" type="workspace">term</fragment-link>',
		],
		["an explicit catalog type", '<fragment-link id="x" type="catalog">term</fragment-link>'],
	])("keeps %s byte for byte after open and save", async (_, markdown) => {
		expect(await openAndSave(markdown, syntax)).toBe(markdown);
	});

	test("writes a workspace fragment link inserted by the editor with its type and branch", async () => {
		expect(await save(scopeFragmentLink, syntax)).toBe(
			'<fragment-link id="qqqq" type="workspace" branch="master">term</fragment-link>',
		);
	});
});

describe("<fragment-link> in Legacy", () => {
	test("keeps a catalog fragment link unchanged", async () => {
		expect(await openAndSave("[fragment-link:bPv60]term[/fragment-link]", Syntax.legacy)).toBe(
			"[fragment-link:bPv60]term[/fragment-link]",
		);
	});

	test("keeps only the id of a workspace fragment link", async () => {
		expect(
			await openAndSave(
				'<fragment-link id="x" type="workspace" branch="master">term</fragment-link>',
				Syntax.legacy,
			),
		).toBe("[fragment-link:x]term[/fragment-link]");
		expect(await save(scopeFragmentLink, Syntax.legacy)).toBe("[fragment-link:qqqq]term[/fragment-link]");
	});
});

describe("<fragment-link> parser context tracking", () => {
	test("records catalog fragment links in parsedContext.fragment, but not workspace ones", async () => {
		const localParsed = await parser.parse(
			'<fragment-link id="local-id">term</fragment-link>',
			new SyntaxContext(Syntax.xml),
		);
		expect(localParsed.parsedContext.fragment.has("local-id")).toBe(true);

		const workspaceParsed = await parser.parse(
			'<fragment-link id="shared-id" type="workspace" branch="master">term</fragment-link>',
			new SyntaxContext(Syntax.xml),
		);
		expect(workspaceParsed.parsedContext.fragment.has("shared-id")).toBe(false);
	});
});

describe("FragmentLink Tiptap mark", () => {
	const createEditor = (content: JSONContent | string) =>
		new Editor({ extensions: [Document, Paragraph, Text, FragmentLink], content });

	test("preserves type and branch through renderHTML and parseHTML and resets them for catalog fragments", () => {
		const editor = createEditor("<p>term</p>");
		editor
			.chain()
			.setTextSelection({ from: 1, to: 5 })
			.setFragmentLink({ id: "req", type: "workspace", branch: "master" })
			.run();

		const html = editor.getHTML();
		expect(html).toContain('data-fragment-link="req"');
		expect(html).toContain('data-fragment-type="workspace"');
		expect(html).toContain('data-fragment-branch="master"');

		const parsedEditor = createEditor(html);
		const mark = parsedEditor.getJSON().content?.[0]?.content?.[0]?.marks?.[0];
		expect(mark).toEqual({
			type: "fragment-link",
			attrs: {
				id: "req",
				type: "workspace",
				branch: "master",
				markupAttrs: null,
				material: null,
				reference: null,
				error: null,
			},
		});

		parsedEditor.chain().setTextSelection({ from: 1, to: 5 }).setFragmentLink({ id: "local" }).run();
		const updatedMark = parsedEditor.getJSON().content?.[0]?.content?.[0]?.marks?.[0];
		expect(updatedMark).toEqual({
			type: "fragment-link",
			attrs: {
				id: "local",
				type: null,
				branch: null,
				markupAttrs: null,
				material: null,
				reference: null,
				error: null,
			},
		});
		expect(parsedEditor.getHTML()).not.toContain("data-fragment-type");
		expect(parsedEditor.getHTML()).not.toContain("data-fragment-branch");

		editor.destroy();
		parsedEditor.destroy();
	});
});
