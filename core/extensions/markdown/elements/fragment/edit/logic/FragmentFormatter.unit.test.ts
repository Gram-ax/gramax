import Path from "@core/FileProvider/Path/Path";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import ArticleScopes from "@ext/articleProvider/logic/ArticleScopes";
import MarkdownFormatter from "@ext/markdown/core/edit/logic/Formatter/Formatter";
import { Syntax } from "@ext/markdown/core/edit/logic/Formatter/Formatters/typeFormats/model/Syntax";
import MarkdownParser from "@ext/markdown/core/Parser/Parser";
import TestContext from "@ext/markdown/core/Parser/ParserContext/TestContext";
import type { JSONContent } from "@tiptap/core";

const parser = new MarkdownParser();
const formatter = new MarkdownFormatter();

const articlePath = new Path("catalog/article.md");
const catalog = {
	basePath: new Path("catalog"),
	articleScopes: new ArticleScopes(),
	customProviders: {
		fragmentProvider: { getArticle: () => undefined },
		commentProvider: {
			assignComment: () => undefined,
			getFilePath: () => new Path("catalog/article.comments.yaml"),
		},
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

const save = (editTree: JSONContent, syntax: Syntax) => formatter.render(editTree, new SyntaxContext(syntax));
const openAndSave = async (markdown: string, syntax: Syntax) => {
	const { editTree } = await parser.parse(markdown, new SyntaxContext(syntax));
	return save(editTree, syntax);
};

const scopeFragment: JSONContent = {
	type: "doc",
	content: [{ type: "fragment", attrs: { id: "qqqq", type: "workspace", branch: "master" } }],
};

describe.each([Syntax.xml, Syntax.github])("<fragment> in %s", (syntax) => {
	test.each([
		["a catalog fragment", '<fragment id="bPv60" />'],
		["a scope fragment with an unknown attribute", '<fragment id="x" type="workspace" branch="master" foo="1" />'],
		["attributes in an unusual order", '<fragment foo="1" branch="master" id="x" type="workspace" />'],
		["an explicit catalog type", '<fragment id="x" type="catalog" />'],
	])("keeps %s byte for byte after open and save", async (_, markdown) => {
		expect(await openAndSave(markdown, syntax)).toBe(markdown);
	});

	test("closes itself with ' />' like every self-closing tag, and changes nothing else", async () => {
		expect(await openAndSave('<fragment id="x" type="workspace" foo="1"/>', syntax)).toBe(
			'<fragment id="x" type="workspace" foo="1" />',
		);
	});

	test("keeps a commented fragment without turning the comment into an attribute", async () => {
		const commented: JSONContent = {
			type: "doc",
			content: [{ type: "fragment", attrs: { id: "x", type: "workspace", comment: { id: "c1" } } }],
		};
		const saved = await save(commented, syntax);

		expect(saved).toContain('<fragment id="x" type="workspace" />');
		expect(await openAndSave(saved, syntax)).toBe(saved);
	});

	test("writes a scope fragment inserted by the editor with its type and branch", async () => {
		expect(await save(scopeFragment, syntax)).toBe('<fragment id="qqqq" type="workspace" branch="master" />');
	});
});

describe("<fragment> in Legacy", () => {
	test("keeps a catalog fragment unchanged", async () => {
		expect(await openAndSave("[fragment:bPv60]", Syntax.legacy)).toBe("[fragment:bPv60]");
	});

	test("keeps only the id of a scope fragment", async () => {
		expect(await openAndSave('<fragment id="x" type="workspace" foo="1"/>', Syntax.legacy)).toBe("[fragment:x]");
		expect(await save(scopeFragment, Syntax.legacy)).toBe("[fragment:qqqq]");
	});
});
