import Path from "@core/FileProvider/Path/Path";
import { Article } from "@core/FileStructue/Article/Article";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import ArticleProvider from "@ext/articleProvider/logic/ArticleProvider";
import ArticleScopes from "@ext/articleProvider/logic/ArticleScopes";
import UiLanguage from "@ext/localization/core/model/Language";
import MarkdownFormatter from "@ext/markdown/core/edit/logic/Formatter/Formatter";
import MarkdownParser from "@ext/markdown/core/Parser/Parser";
import TestContext from "@ext/markdown/core/Parser/ParserContext/TestContext";
import Renderer from "@ext/markdown/core/render/components/Renderer";
import { FragmentLinkHoverTooltip } from "@ext/markdown/elements/fragment-link/edit/logic/FragmentLinkHoverTooltip";
import FragmentLink from "@ext/markdown/elements/fragment-link/render/components/FragmentLink";
import HTMLFragmentLink from "@ext/markdown/elements/fragment-link/render/components/HTMLFragmentLink";
import { type MaterialIdentity, sameMaterialIdentity } from "@ext/serach/Searcher";
import { fireEvent, render } from "@testing-library/react";
import type { JSONContent } from "@tiptap/core";

jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => ({
	useApiUrlCreator: () => "api",
}));
jest.mock("@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider", () => ({
	useCatalogPropsStore: () => ({ name: "own" }),
}));
jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { value: {} },
}));
jest.mock("@core-ui/ContextServices/isMobileService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { value: false },
}));
jest.mock("@ext/markdown/elements/fragment-link/edit/logic/FragmentLinkHoverTooltip", () => ({
	FragmentLinkHoverTooltip: jest.fn().mockImplementation(() => ({
		setFragmentId: jest.fn(),
		setComponent: jest.fn(),
		closeComponent: jest.fn(),
	})),
}));

const parser = new MarkdownParser();
const formatter = new MarkdownFormatter();
const markup = '<fragment-link id="shared">Visible **label**</fragment-link>';
const source = (path: string, content = "Unchanged source") =>
	new Article({
		ref: { path: new Path(path), storageId: "" },
		parent: null,
		props: { title: path },
		content,
		logicPath: path,
		fs: null,
		lastModified: 0,
	});
const fixture = (owner = "tools", path = "tools/fragments/nested/shared.md") => {
	const scopes = new ArticleScopes();
	const local = new Map<string, Article>();
	const shared = new Map<string, Article>();
	const article = source("own/article.md", "");
	const catalog = (name: string, articles: Map<string, Article>) =>
		({
			name,
			props: { language: UiLanguage.ru },
			basePath: new Path(name),
			articleScopes: scopes,
			customProviders: { fragmentProvider: { getArticle: (id: string) => articles.get(id) } },
			findArticleByItemRef: () => article,
		}) as unknown as ReadonlyCatalog;
	const own = catalog("own", local);
	const tools = catalog(owner, shared);
	scopes.register("workspace", {
		title: { en: "workspace" },
		resolve: async (_kind, id) => {
			const found = shared.get(id);
			return found ? { article: found, owner: tools } : null;
		},
	});
	shared.set("shared", source(path));
	const context = new TestContext(article.ref, own, null, parser, formatter);
	return { own, tools, local, shared, context };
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
const marker = (container: HTMLElement) => {
	const element = container.querySelector<HTMLElement>("[data-fragment-link]");
	expect(element).not.toBeNull();
	return element;
};
const show = (mode: string, tree: JSONContent, context: TestContext) => {
	if (mode === "read") return render(Renderer(tree, { components: { "fragment-link": FragmentLink } })).container;
	const container = document.createElement("div");
	container.innerHTML = parser.getHtml(tree, context);
	return container;
};

describe("resolved inline identity in read renderer", () => {
	const mode = "read";
	test("emits the confirmed source and separate lookup evidence while preserving nested children", async () => {
		const { context } = fixture();
		const parsed = await parser.parse(markup, context);
		const container = show(mode, parsed.tree, context);
		const element = marker(container);
		expect(identity(element)).toEqual({
			kind: "fragment",
			owner: "tools",
			path: "tools/fragments/nested/shared.md",
		});
		expect(element.dataset.materialReferenceId).toBe("shared");
		expect(element.dataset.materialReferenceScope).toBe("");
		expect(element.dataset.materialReferenceLookedUpIn).toBe("own");
		expect(container.textContent).toBe("Visible label");
		expect(container.querySelector("strong").textContent).toBe("label");
	});

	test("matches explicit workspace selection and nested owner aliases but distinguishes a local shadow and template kind", async () => {
		const { context, own, tools, shared, local } = fixture();
		const { resolved } = await ArticleProvider.lookup(own, "fragment", "shared", "workspace");
		const selected: MaterialIdentity = {
			kind: "fragment",
			owner: resolved.owner.name,
			path: resolved.article.ref.path.removeExtraSymbols.value,
		};
		const direct = marker(show(mode, (await parser.parse(markup, context)).tree, context));
		const nested = marker(
			show(mode, (await parser.parse(markup, context.createContext(shared.get("shared"), tools))).tree, context),
		);
		expect(sameMaterialIdentity(selected, identity(direct))).toBe(true);
		expect(sameMaterialIdentity(selected, identity(nested))).toBe(true);
		expect(nested.dataset.materialReferenceLookedUpIn).toBe("tools");
		local.set("shared", source("own/.gramax/fragments/shared.md"));
		const shadow = marker(show(mode, (await parser.parse(markup, context)).tree, context));
		expect(shadow.dataset.fragmentLink).toBe(direct.dataset.fragmentLink);
		expect(sameMaterialIdentity(selected, identity(shadow))).toBe(false);
		expect(sameMaterialIdentity({ ...selected, kind: "template" }, identity(direct))).toBe(false);
	});

	test("refreshes source metadata when both the inline label and source text stay unchanged", async () => {
		const { context, local, shared } = fixture();
		const before = marker(show(mode, (await parser.parse(markup, context)).tree, context));
		shared.set("shared", source("tools/fragments/moved/shared.md"));
		const moved = marker(show(mode, (await parser.parse(markup, context)).tree, context));
		expect(moved.textContent).toBe(before.textContent);
		expect(identity(moved)).toEqual({ ...identity(before), path: "tools/fragments/moved/shared.md" });
		local.set("shared", source("own/.gramax/fragments/shared.md"));
		const shadow = marker(show(mode, (await parser.parse(markup, context)).tree, context));
		expect(identity(shadow).owner).toBe("own");
	});

	test("retains visible children and the hover id without inventing a source for missing or legacy metadata", async () => {
		const { context, shared } = fixture();
		shared.clear();
		const container = show(mode, (await parser.parse(markup, context)).tree, context);
		const missing = marker(container);
		expect(container.textContent).toBe("Visible label");
		expect(missing.dataset.fragmentLink).toBe("shared");
		expect(missing.hasAttribute("data-material-kind")).toBe(false);
		expect(missing.hasAttribute("data-material-reference-id")).toBe(false);
		const legacy = render(<FragmentLink id="shared">Legacy label</FragmentLink>);
		expect(marker(legacy.container).hasAttribute("data-material-kind")).toBe(false);
		expect(legacy.container.textContent).toBe("Legacy label");
	});

	test("omits internal data-material-* attributes in HTML export output", async () => {
		const { context } = fixture();
		const parsed = await parser.parse(markup, context);
		const container = show("html", parsed.tree, context);
		const element = marker(container);
		expect(element.dataset.fragmentLink).toBe("shared");
		for (const attr of [
			"data-material-kind",
			"data-material-owner",
			"data-material-path",
			"data-material-reference-id",
			"data-material-reference-looked-up-in",
			"data-material-reference-scope",
		]) {
			expect(element.hasAttribute(attr)).toBe(false);
		}
		expect(container.textContent).toBe("Visible label");
		const direct = render(<HTMLFragmentLink id="shared">Direct</HTMLFragmentLink>);
		expect(marker(direct.container).hasAttribute("data-material-kind")).toBe(false);
	});

	test("serializes arbitrary resolved owner and path values as safe DOM attributes", async () => {
		const owner = 'tools" onmouseover="forged <>& Ω';
		const path = 'tools/fragments/" <script>forged</script> & Ω.md';
		const { context } = fixture(owner, path);
		const container = show(mode, (await parser.parse(markup, context)).tree, context);
		const element = marker(container);
		expect(identity(element)).toEqual({ kind: "fragment", owner, path: new Path(path).removeExtraSymbols.value });
		expect(element.hasAttribute("onmouseover")).toBe(false);
		expect(container.querySelector("script")).toBeNull();
		expect(container.textContent).toBe("Visible label");
	});
});

test("keeps the existing lazy hover bound to the authored id", async () => {
	const { context } = fixture();
	const container = show("read", (await parser.parse(markup, context)).tree, context);
	fireEvent.mouseEnter(marker(container));
	const tooltip = jest.mocked(FragmentLinkHoverTooltip).mock.results.at(-1).value;
	expect(tooltip.setFragmentId).toHaveBeenCalledWith("shared", "api", undefined);
	expect(tooltip.setComponent).toHaveBeenCalledWith(marker(container));
});
