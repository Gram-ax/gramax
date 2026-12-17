import getRenderData from "@app/commands/elements/fragment/getRenderData";
import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import { Article } from "@core/FileStructue/Article/Article";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import FetchService from "@core-ui/ApiServices/FetchService";
import ResourceService from "@core-ui/ContextServices/ResourceService/ResourceService";
import ArticleProvider from "@ext/articleProvider/logic/ArticleProvider";
import ArticleScopes from "@ext/articleProvider/logic/ArticleScopes";
import UiLanguage, { ContentLanguage } from "@ext/localization/core/model/Language";
import MarkdownFormatter from "@ext/markdown/core/edit/logic/Formatter/Formatter";
import { Syntax } from "@ext/markdown/core/edit/logic/Formatter/Formatters/typeFormats/model/Syntax";
import { getSchema } from "@ext/markdown/core/edit/logic/Prosemirror/schema";
import MarkdownParser from "@ext/markdown/core/Parser/Parser";
import TestContext from "@ext/markdown/core/Parser/ParserContext/TestContext";
import Renderer from "@ext/markdown/core/render/components/Renderer";
import FragmentComponent from "@ext/markdown/elements/fragment/edit/components/FragmentComponent";
import FragmentUpdateService from "@ext/markdown/elements/fragment/edit/components/FragmentUpdateService";
import FragmentExtension from "@ext/markdown/elements/fragment/edit/model/fragment";
import Fragment from "@ext/markdown/elements/fragment/render/components/Fragment";
import User from "@ext/security/logic/User/User";
import { type MaterialIdentity, sameMaterialIdentity } from "@ext/serach/Searcher";
import { act, render } from "@testing-library/react";
import { Editor } from "@tiptap/core";
import Document from "@tiptap/extension-document";
import Text from "@tiptap/extension-text";
import type { NodeViewProps } from "@tiptap/react";
import { createElement, type ReactNode } from "react";

jest.mock("@core-ui/ApiServices/FetchService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { fetch: jest.fn() },
}));
jest.mock("@core-ui/ContextServices/ResourceService/ResourceService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { Provider: jest.fn(({ children }: { children: ReactNode }) => children) },
}));
jest.mock("@ext/markdown/core/element/NodeViewContextableWrapper", () => ({
	NodeViewContextableWrapper: ({ children }: { children: ReactNode }) => children,
}));
jest.mock("@ext/markdown/elements/article/edit/helpers/useBlockToolbar", () => ({ useBlockToolbar: jest.fn() }));
jest.mock("@ext/markdown/elements/comment/edit/components/View/BlockCommentView", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: ({ children }: { children: ReactNode }) => children,
}));
jest.mock("@ext/markdown/elements/fragment/edit/components/FragmentActions", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: () => null,
}));
jest.mock("@ext/markdown/elements/fragment/edit/components/Tab/FragmentService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { openItem: jest.fn() },
}));

const parser = new MarkdownParser();
const formatter = new MarkdownFormatter();
const source = (path: string, content: string) =>
	new Article({
		ref: { path: new Path(path), storageId: "" },
		parent: null,
		props: { title: path },
		content,
		logicPath: path,
		fs: null,
		lastModified: 0,
	});

const fixture = (syntax = Syntax.xml) => {
	const scopes = new ArticleScopes();
	const local = new Map<string, Article>();
	const shared = new Map<string, Article>();
	const article = source("own/article.md", "");
	const makeCatalog = (name: string, articles: Map<string, Article>) =>
		({
			name,
			props: { language: UiLanguage.ru },
			basePath: new Path(name),
			articleScopes: scopes,
			customProviders: {
				fragmentProvider: { getArticle: (id: string) => articles.get(id) },
				commentProvider: {
					assignComment: () => undefined,
					getFilePath: () => new Path(`${name}/comments.yaml`),
				},
			},
			findArticleByItemRef: () => article,
			getPathname: async () => null,
		}) as unknown as ReadonlyCatalog;
	const own = makeCatalog("own", local);
	const tools = makeCatalog("tools", shared);
	scopes.register("workspace", {
		title: { en: "workspace" },
		resolve: async (_kind, id) => {
			const found = shared.get(id);
			return found ? { article: found, owner: tools } : null;
		},
	});
	shared.set("shared", source("tools/fragments/nested/shared.md", "Shared text"));
	const context = new TestContext(article.ref, own, null, parser, formatter, { syntax });
	return { own, tools, local, shared, context };
};

const editorProps = (attrs: Record<string, unknown>) =>
	({ node: getSchema().nodes.fragment.create(attrs) }) as unknown as NodeViewProps;
const marker = (container: HTMLElement, id = "shared") => {
	const element = container.querySelector<HTMLElement>(`[data-fragment-id="${id}"]`);
	expect(element).not.toBeNull();
	return element;
};
const identity = (element: HTMLElement): MaterialIdentity => {
	expect(element.dataset.materialKind).toBe("fragment");
	expect(element.dataset.materialOwner).toBeTruthy();
	expect(element.dataset.materialPath).toBeTruthy();
	return {
		kind: element.dataset.materialKind as MaterialIdentity["kind"],
		owner: element.dataset.materialOwner,
		path: element.dataset.materialPath,
	};
};

const selectedSource = async (catalog: ReadonlyCatalog): Promise<MaterialIdentity> => {
	const { resolved } = await ArticleProvider.lookup(catalog, "fragment", "shared", "workspace");
	expect(resolved).not.toBeNull();
	return {
		kind: "fragment",
		owner: resolved.owner.name,
		path: resolved.article.ref.path.removeExtraSymbols.value,
	};
};

describe("resolved block fragment identity", () => {
	afterEach(() => jest.clearAllMocks());

	test.each(["read", "edit"])("keeps the authoritative source and lookup evidence in %s rendering", async (mode) => {
		const { context } = fixture();
		const parsed = await parser.parse('<fragment id="shared" type="workspace" />', context);
		const { container } = render(
			mode === "read" ? (
				Renderer(parsed.tree, { components: { fragment: Fragment } })
			) : (
				<FragmentComponent {...editorProps(parsed.tree.content[0].attrs)} />
			),
		);
		const element = marker(container);
		expect(identity(element)).toEqual({
			kind: "fragment",
			owner: "tools",
			path: "tools/fragments/nested/shared.md",
		});
		expect(element.dataset.materialReferenceId).toBe("shared");
		expect(element.dataset.materialReferenceScope).toBe("workspace");
		expect(element.dataset.materialReferenceLookedUpIn).toBe("own");
		expect(container.textContent).toContain("Shared text");
	});

	test("replaces metadata from authored markup with the source actually looked up", async () => {
		const { context, local } = fixture();
		local.set("shared", source("own/.gramax/fragments/shared.md", "Local shadow"));
		const parsed = await parser.parse(
			'<fragment id="shared" owner="tools" path="tools/fragments/nested/shared.md" material="forged" reference="forged" />',
			context,
		);
		const { container } = render(Renderer(parsed.tree, { components: { fragment: Fragment } }));
		expect(identity(marker(container))).toEqual({
			kind: "fragment",
			owner: "own",
			path: "own/.gramax/fragments/shared.md",
		});
		expect(container.textContent).toContain("Local shadow");
	});

	test("refreshes the rendered content and its resolved source together", async () => {
		const { context, local } = fixture();
		const parsed = await parser.parse('<fragment id="shared" />', context);
		const props = editorProps(parsed.tree.content[0].attrs);
		const { container, rerender } = render(<FragmentComponent {...props} />);
		expect(identity(marker(container)).owner).toBe("tools");
		local.set("shared", source("own/.gramax/fragments/shared.md", "New shadow"));
		const updated = await parser.parse('<fragment id="shared" />', context);
		jest.mocked(FetchService.fetch).mockResolvedValue({
			ok: true,
			json: async () => updated.tree.content[0].attrs,
		} as never);
		const api = {
			clearArticlesContentWithFragment: () => "clear",
			getFragmentRenderData: () => "render",
		} as unknown as ApiUrlCreator;
		await act(() => FragmentUpdateService.updateContent("shared", api));
		expect(container.textContent).toContain("New shadow");
		expect(identity(marker(container))).toEqual({
			kind: "fragment",
			owner: "own",
			path: "own/.gramax/fragments/shared.md",
		});
		rerender(
			<FragmentComponent
				{...editorProps({ ...props.node.attrs, owner: "new-owner", path: "new-path", material: null })}
			/>,
		);
		expect(marker(container).hasAttribute("data-material-kind")).toBe(false);
	});

	test("discards copied HTML source metadata before the editor can confirm an identity", () => {
		const editor = new Editor({
			extensions: [Document, Text, FragmentExtension],
			content:
				'<fragment-react-component id="shared" type="workspace" owner="tools" path="tools/fragments/nested/shared.md" material="forged" reference="forged"></fragment-react-component>',
		});
		try {
			const attrs = editor.getJSON().content[0].attrs;
			expect(attrs.id).toBe("shared");
			expect(attrs.type).toBe("workspace");
			expect(attrs.owner).toBeNull();
			expect(attrs.path).toBeNull();
			expect(attrs.material).toBeNull();
			expect(attrs.reference).toBeNull();
		} finally {
			editor.destroy();
		}
	});

	test.each([Syntax.xml, Syntax.github, Syntax.legacy])(
		"keeps authored Markdown in %s without persisting runtime metadata",
		async (syntax) => {
			const { context } = fixture(syntax);
			const markup =
				syntax === Syntax.legacy
					? "[fragment:shared]"
					: '<fragment id="shared" type="workspace" branch="master" foo="1" />';
			const parsed = await parser.parse(markup, context);
			expect(parsed.tree.content[0].attrs.path).toBe("tools/fragments/nested/shared.md");
			expect(await formatter.render(parsed.tree, context)).toBe(markup);
		},
	);

	test("keeps legacy content renderable while absent source evidence cannot create a canonical marker", () => {
		const { container } = render(
			createElement(Fragment, { id: "shared", owner: "tools", content: [{ type: "text", text: "Legacy text" }] }),
		);
		expect(container.textContent).toBe("Legacy text");
		expect(marker(container).hasAttribute("data-material-kind")).toBe(false);
	});
});

describe("block fragment aliases and shadow controls", () => {
	afterEach(() => jest.clearAllMocks());

	test.each(["read", "edit"])(
		"matches an unscoped workspace fallback in %s rendering despite different authored scopes",
		async (mode) => {
			const { own, context } = fixture();
			const selected = await selectedSource(own);
			const parsed = await parser.parse('<fragment id="shared" />', context);
			const { container } = render(
				mode === "read" ? (
					Renderer(parsed.tree, { components: { fragment: Fragment } })
				) : (
					<FragmentComponent {...editorProps(parsed.tree.content[0].attrs)} />
				),
			);
			const element = marker(container);
			const selectedReference = { scope: "workspace" };
			expect(element.dataset.materialReferenceScope).toBe("");
			expect(element.dataset.materialReferenceLookedUpIn).toBe("own");
			expect(element.dataset.materialReferenceScope === selectedReference.scope).toBe(false);
			expect(sameMaterialIdentity(identity(element), selected)).toBe(true);
		},
	);

	test.each(["read", "edit"])(
		"matches a nested owner lookup in %s rendering and preserves both markers",
		async (mode) => {
			const { own, context, local, shared } = fixture();
			shared.set("shared", source("tools/.gramax/fragments/shared.md", "Nested shared"));
			shared.set("outer", source("tools/fragments/outer.md", 'Outer text\n\n<fragment id="shared" />'));
			local.set("shared", source("own/.gramax/fragments/shared.md", "Consumer shadow"));
			const selected = await selectedSource(own);
			const parsed = await parser.parse('<fragment id="outer" type="workspace" />', context);
			const { container } = render(
				mode === "read" ? (
					Renderer(parsed.tree, { components: { fragment: Fragment } })
				) : (
					<FragmentComponent {...editorProps(parsed.tree.content[0].attrs)} />
				),
			);
			const outer = marker(container, "outer");
			const inner = marker(container);
			expect(outer.contains(inner)).toBe(true);
			expect(identity(outer)).toEqual({ kind: "fragment", owner: "tools", path: "tools/fragments/outer.md" });
			expect(outer.dataset.materialReferenceScope).toBe("workspace");
			expect(outer.dataset.materialReferenceLookedUpIn).toBe("own");
			expect(inner.dataset.materialReferenceScope).toBe("");
			expect(inner.dataset.materialReferenceLookedUpIn).toBe("tools");
			expect(inner.dataset.materialReferenceScope === outer.dataset.materialReferenceScope).toBe(false);
			expect(sameMaterialIdentity(identity(inner), selected)).toBe(true);
			expect(container.textContent).toContain("Nested shared");
			expect(container.textContent).not.toContain("Consumer shadow");
			expect(jest.mocked(ResourceService.Provider).mock.calls.map(([props]) => props)).toContainEqual(
				expect.objectContaining({ id: "shared", articleCatalog: "tools", articleScope: undefined }),
			);
		},
	);

	test("rejects a local shadow and a different kind even when the authored id is identical", async () => {
		const { own, context, local } = fixture();
		const selected = await selectedSource(own);
		local.set("shared", source("own/.gramax/fragments/shared.md", "Local shadow"));
		const parsed = await parser.parse(
			'<fragment id="shared" />\n\n<fragment id="shared" type="workspace" />',
			context,
		);
		const { container } = render(Renderer(parsed.tree, { components: { fragment: Fragment } }));
		const [shadow, explicit] = Array.from(container.querySelectorAll<HTMLElement>('[data-fragment-id="shared"]'));
		expect(identity(shadow)).toEqual({ kind: "fragment", owner: "own", path: "own/.gramax/fragments/shared.md" });
		expect(sameMaterialIdentity(identity(shadow), selected)).toBe(false);
		expect(sameMaterialIdentity(identity(explicit), selected)).toBe(true);
		expect(sameMaterialIdentity(identity(explicit), { ...selected, kind: "template" })).toBe(false);
	});

	test("rejects an old target after source replacement despite identical lookup evidence", async () => {
		const { own, context, shared } = fixture();
		const selected = await selectedSource(own);
		shared.set("shared", source("tools/fragments/moved/shared.md", "Moved source"));
		const parsed = await parser.parse('<fragment id="shared" type="workspace" />', context);
		const { container } = render(Renderer(parsed.tree, { components: { fragment: Fragment } }));
		const element = marker(container);
		expect(element.dataset.materialReferenceId).toBe("shared");
		expect(element.dataset.materialReferenceScope).toBe("workspace");
		expect(element.dataset.materialReferenceLookedUpIn).toBe("own");
		expect(identity(element)).toEqual({
			kind: "fragment",
			owner: "tools",
			path: "tools/fragments/moved/shared.md",
		});
		expect(sameMaterialIdentity(identity(element), selected)).toBe(false);
	});

	test("keeps the standard missing-source fallback when authored metadata names a source", async () => {
		const { context, shared } = fixture();
		shared.clear();
		const parsed = await parser.parse(
			'<fragment id="shared" type="workspace" owner="tools" path="tools/fragments/nested/shared.md" material="forged" />',
			context,
		);
		const { container } = render(Renderer(parsed.tree, { components: { fragment: Fragment } }));
		expect(container.querySelector("[data-material-kind]")).toBeNull();
		expect(container.querySelector("[role=alert]")).not.toBeNull();
	});

	test("returns the same confirmed metadata through the refresh command", async () => {
		const { own, tools, context, local } = fixture();
		const command = Object.assign(Object.create(getRenderData) as typeof getRenderData, {
			// biome-ignore lint/style/useNamingConvention: Command injection contract
			_app: {
				wm: { current: () => ({ getCatalog: async () => own }) },
				sitePresenterFactory: {
					fromContext: () => ({
						serializeArticleProps: async (article: Article) => ({
							title: article.getTitle(),
							ref: { path: article.ref.path.value },
						}),
					}),
				},
				parserContextFactory: {
					fromArticle: async (article: Article, catalog: ReadonlyCatalog) =>
						context.createContext(article, catalog),
				},
			},
		});
		const ctx: Context = {
			user: new User(),
			contentLanguage: ContentLanguage.ru,
			cookie: null,
			viewId: {},
			ui: UiLanguage.ru,
			theme: undefined,
			domain: "localhost",
			toSpan: () => "<redacted>",
		};
		const selected = await selectedSource(own);
		const scoped = await command.do({ ctx, fragmentId: "shared", catalogName: own.name, scope: "workspace" });
		expect(sameMaterialIdentity(scoped.material, selected)).toBe(true);
		expect(scoped.reference).toEqual({ kind: "fragment", id: "shared", lookedUpIn: "own", scope: "workspace" });
		expect(scoped.owner).toBe(tools.name);
		local.set("shared", source("own/.gramax/fragments/shared.md", "Local shadow"));
		const unscoped = await command.do({ ctx, fragmentId: "shared", catalogName: own.name });
		expect(sameMaterialIdentity(unscoped.material, selected)).toBe(false);
		expect(unscoped.reference).toEqual({ kind: "fragment", id: "shared", lookedUpIn: "own", scope: undefined });
		expect(unscoped.owner).toBe(own.name);
	});
});
