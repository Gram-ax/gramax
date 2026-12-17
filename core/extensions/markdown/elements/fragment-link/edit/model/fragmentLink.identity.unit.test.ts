import { materialDependencyEvidence } from "@core/ContentCache/Dependency";
import Path from "@core/FileProvider/Path/Path";
import { Article } from "@core/FileStructue/Article/Article";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import ArticleProvider from "@ext/articleProvider/logic/ArticleProvider";
import ArticleScopes from "@ext/articleProvider/logic/ArticleScopes";
import UiLanguage from "@ext/localization/core/model/Language";
import MarkdownFormatter from "@ext/markdown/core/edit/logic/Formatter/Formatter";
import { Syntax } from "@ext/markdown/core/edit/logic/Formatter/Formatters/typeFormats/model/Syntax";
import MarkdownParser from "@ext/markdown/core/Parser/Parser";
import { createPrivateParserContext } from "@ext/markdown/core/Parser/ParserContext/PrivateParserContext";
import TestContext from "@ext/markdown/core/Parser/ParserContext/TestContext";
import FragmentLink from "@ext/markdown/elements/fragment-link/edit/model/fragmentLink";
import fragmentLinkToken from "@ext/markdown/elements/fragment-link/edit/model/fragmentLinkToken";
import { resolveFragmentLink } from "@ext/markdown/elements/fragment-link/render/model/fragmentLink";
import Paragraph from "@ext/markdown/elements/paragraph/edit/model/paragraph";
import Strong from "@ext/markdown/elements/strong/edit/strong";
import { type MaterialIdentity, sameMaterialIdentity } from "@ext/serach/Searcher";
import { Editor, type JSONContent } from "@tiptap/core";
import Document from "@tiptap/extension-document";
import Text from "@tiptap/extension-text";

const parser = new MarkdownParser();
const formatter = new MarkdownFormatter();
const markup = '<fragment-link id="shared">Visible **label**</fragment-link>';
const source = (path: string, content = "Unchanged source text") =>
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
	const tools = catalog("tools", shared);
	const unregisterScope = scopes.register("workspace", {
		title: { en: "workspace" },
		resolve: async (_kind, id) => {
			const found = shared.get(id);
			return found ? { article: found, owner: tools } : null;
		},
	});
	shared.set("shared", source("tools/fragments/nested/shared.md"));
	const context = new TestContext(article.ref, own, null, parser, formatter, { syntax });
	return { own, tools, local, shared, scopes, context, unregisterScope };
};

const linkAttrs = (tree: JSONContent) => {
	for (const node of tree.content ?? []) {
		const mark = node.marks?.find((mark) => mark.type === "fragment-link");
		if (mark) return mark.attrs;
		const nested = linkAttrs(node);
		if (nested) return nested;
	}
};
const selectedSource = async (catalog: ReadonlyCatalog): Promise<MaterialIdentity> => {
	const { resolved } = await ArticleProvider.lookup(catalog, "fragment", "shared", "workspace");
	expect(resolved).not.toBeNull();
	return { kind: "fragment", owner: resolved.owner.name, path: resolved.article.ref.path.removeExtraSymbols.value };
};
const editor = (content: JSONContent | string) =>
	new Editor({ extensions: [Document, Paragraph, Text, Strong, FragmentLink], content });

describe("resolved inline fragment identity", () => {
	test("retains the resolved source and dependency through the editor schema", async () => {
		const { context, own } = fixture();
		const parsed = await parser.parse(markup, context);
		const attrs = linkAttrs(parsed.tree);
		expect(attrs.material).toEqual(await selectedSource(own));
		expect(attrs.reference).toEqual({ kind: "fragment", id: "shared", lookedUpIn: "own", scope: undefined });
		const dependency = parsed.dependencies.list.find((dependency) => dependency.kind === "fragment");
		expect(materialDependencyEvidence(dependency)).toEqual({
			material: attrs.material,
			reference: attrs.reference,
		});
		expect(parsed.dependencies.complete).toBe(true);
		expect(parsed.parsedContext.fragment.has("shared")).toBe(true);
		const instance = editor(parsed.tree);
		try {
			const element = instance.view.dom.querySelector<HTMLElement>("[data-fragment-link]");
			expect(element.dataset.materialKind).toBe("fragment");
			expect(element.dataset.materialOwner).toBe("tools");
			expect(element.dataset.materialPath).toBe("tools/fragments/nested/shared.md");
			expect(element.dataset.materialReferenceId).toBe("shared");
			expect(element.dataset.materialReferenceScope).toBe("");
			expect(element.dataset.materialReferenceLookedUpIn).toBe("own");
			expect(element.classList.contains("fragment-link-mark")).toBe(true);
			expect(element.textContent).toContain("Visible");
		} finally {
			instance.destroy();
		}
	});

	test("resolves the inline source through the same dependency contract", async () => {
		const { context, own } = fixture();
		const privateContext = createPrivateParserContext(context);
		const attrs = await resolveFragmentLink(privateContext, "shared");
		expect(attrs.id).toBe("shared");
		expect(attrs.material).toEqual(await selectedSource(own));
		expect(attrs.reference.lookedUpIn).toBe("own");
		expect(context.dependencies().list.some((dependency) => dependency.kind === "fragment")).toBe(true);
	});

	test("matches explicit workspace selection and nested owner lookup while rejecting local shadows and other kinds", async () => {
		const { context, own, tools, shared, local } = fixture();
		const selected = await selectedSource(own);
		const direct = linkAttrs((await parser.parse(markup, context)).tree);
		const nested = linkAttrs((await parser.parse(markup, context.createContext(shared.get("shared"), tools))).tree);
		expect(direct.material).toEqual(selected);
		expect(nested.material).toEqual(selected);
		expect(sameMaterialIdentity(selected, direct.material)).toBe(true);
		expect(sameMaterialIdentity(selected, nested.material)).toBe(true);
		expect(nested.reference.lookedUpIn).toBe("tools");
		local.set("shared", source("own/.gramax/fragments/shared.md"));
		const shadow = linkAttrs((await parser.parse(markup, context)).tree);
		expect(sameMaterialIdentity(selected, shadow.material)).toBe(false);
		expect(sameMaterialIdentity(selected, { ...selected, kind: "template" })).toBe(false);
	});

	test("re-resolves unchanged text after the source owner or path changes", async () => {
		const { context, local, shared } = fixture();
		const before = linkAttrs((await parser.parse(markup, context)).tree);
		shared.set("shared", source("tools/fragments/moved/shared.md"));
		const moved = linkAttrs((await parser.parse(markup, context)).tree);
		expect(moved.material).toEqual({ ...before.material, path: "tools/fragments/moved/shared.md" });
		local.set("shared", source("own/.gramax/fragments/shared.md"));
		const shadow = linkAttrs((await parser.parse(markup, context)).tree);
		expect(shadow.material).toEqual({ kind: "fragment", owner: "own", path: "own/.gramax/fragments/shared.md" });
	});

	test("resolves explicit workspace fragment-link to workspace scope even when shadowed by a local fragment", async () => {
		const { context, own, local } = fixture();
		local.set("shared", source("own/.gramax/fragments/shared.md"));
		const workspaceMarkup = '<fragment-link id="shared" type="workspace" branch="master">Shared</fragment-link>';
		const parsed = await parser.parse(workspaceMarkup, context);
		const attrs = linkAttrs(parsed.tree);
		expect(attrs.type).toBe("workspace");
		expect(attrs.branch).toBe("master");
		expect(attrs.material).toEqual(await selectedSource(own));
		expect(attrs.reference).toEqual({ kind: "fragment", id: "shared", lookedUpIn: "own", scope: "workspace" });
		expect(parsed.parsedContext.fragment.has("shared")).toBe(false);
		expect(await formatter.render(parsed.tree, context)).toBe(workspaceMarkup);
	});

	test.each(["missing", "unavailable", "loading"])(
		"leaves %s sources unconfirmed and records completeness",
		async (state) => {
			const { context, shared, scopes, unregisterScope } = fixture();
			shared.clear();
			if (state !== "missing") {
				unregisterScope();
				scopes.register("workspace", {
					title: { en: "workspace" },
					resolve: async () => {
						if (state === "unavailable") throw new Error("Unavailable scope");
						return null;
					},
					notReady: async () => (state === "loading" ? { state: "loading", text: { en: "Loading" } } : null),
				});
			}
			const parsed = await parser.parse(markup, context);
			const attrs = linkAttrs(parsed.tree);
			expect(attrs.id).toBe("shared");
			expect(attrs.material).toBeNull();
			expect(attrs.reference).toBeNull();
			expect(attrs.error.reason).toBe(
				state === "loading" ? "scope-not-ready" : state === "missing" ? "not-found-in-scopes" : state,
			);
			expect(parsed.dependencies.complete).toBe(state === "missing");
			expect(
				parsed.dependencies.list.find((dependency) => dependency.kind === "fragment").fingerprint,
			).toBeNull();
		},
	);

	test.each([true, false])("discards authored runtime identity with parser context %s", async (hasContext) => {
		const { context, local } = fixture();
		local.set("shared", source("own/.gramax/fragments/shared.md"));
		const attrs = await fragmentLinkToken(hasContext ? createPrivateParserContext(context) : undefined).getAttrs(
			{ attrs: { id: "shared", material: "forged", reference: "forged", owner: "tools", path: "forged" } },
			[],
			0,
		);
		expect(attrs.material ?? null).toEqual(
			hasContext ? { kind: "fragment", owner: "own", path: "own/.gramax/fragments/shared.md" } : null,
		);
		expect(attrs.reference ?? null).toEqual(
			hasContext ? { kind: "fragment", id: "shared", lookedUpIn: "own", scope: undefined } : null,
		);
	});

	test.each(["unavailable", "loading", "failed"])(
		"keeps a resolved fallback incomplete while an earlier scope is %s",
		async (state) => {
			const { context, scopes, unregisterScope } = fixture();
			const workspace = scopes.get("workspace");
			unregisterScope();
			scopes.register("earlier", {
				title: { en: "earlier" },
				resolve: async () => {
					if (state === "unavailable") throw new Error("Earlier source unavailable");
					return null;
				},
				notReady: async () => ({ state: state === "failed" ? "failed" : "loading", text: { en: "Not ready" } }),
			});
			scopes.register("workspace", workspace);
			const parsed = await parser.parse(markup, context);
			expect(linkAttrs(parsed.tree).material.owner).toBe("tools");
			expect(parsed.dependencies.complete).toBe(false);
		},
	);

	test("discards copied HTML metadata while retaining the authored id and label", () => {
		const instance = editor(
			'<p><span data-fragment-link="shared" material="forged" reference="forged" data-material-kind="fragment" data-material-owner="tools" data-material-path="forged">Label</span></p>',
		);
		try {
			const attrs = linkAttrs(instance.getJSON());
			expect(attrs.id).toBe("shared");
			expect(attrs.material).toBeNull();
			expect(attrs.reference).toBeNull();
			expect(instance.getText()).toBe("Label");
			expect(instance.getHTML()).not.toContain("data-material-kind");
		} finally {
			instance.destroy();
		}
	});

	test("re-resolves a fallback to the earlier shadow after its scope finishes loading", async () => {
		const { context, own, scopes, unregisterScope } = fixture();
		const workspace = scopes.get("workspace");
		unregisterScope();
		let ready = false;
		const shadow = source("own/.gramax/fragments/shared.md");
		scopes.register("earlier", {
			title: { en: "earlier" },
			resolve: async () => (ready ? { article: shadow, owner: own } : null),
			notReady: async () => (ready ? null : { state: "loading", text: { en: "Loading" } }),
		});
		scopes.register("workspace", workspace);
		const fallback = await parser.parse(markup, context);
		expect(linkAttrs(fallback.tree).material.owner).toBe("tools");
		expect(fallback.dependencies.complete).toBe(false);
		ready = true;
		const refreshed = await parser.parse(markup, context.createContext(context.getArticle(), own));
		expect(linkAttrs(refreshed.tree).material).toEqual({
			kind: "fragment",
			owner: "own",
			path: shadow.ref.path.value,
		});
		expect(refreshed.dependencies.complete).toBe(true);
	});

	test("clears confirmed metadata when the editor command changes the authored id", async () => {
		const { context } = fixture();
		const instance = editor((await parser.parse(markup, context)).tree);
		try {
			instance.commands.selectAll();
			expect(instance.commands.setFragmentLink({ id: "other" })).toBe(true);
			const attrs = linkAttrs(instance.getJSON());
			expect(attrs.id).toBe("other");
			expect(attrs.material).toBeNull();
			expect(attrs.reference).toBeNull();
		} finally {
			instance.destroy();
		}
	});

	test.each([Syntax.xml, Syntax.legacy, Syntax.github])(
		"round-trips authored markup in %s without runtime attributes",
		async (syntax) => {
			const { context } = fixture(syntax);
			const initial = await parser.parse(markup, context);
			expect(linkAttrs(initial.tree).material).toBeTruthy();
			const formatted = await formatter.render(initial.tree, context);
			expect(formatted).not.toMatch(/material|reference|owner|path/);
			const roundTrip = await parser.parse(formatted, context);
			expect(linkAttrs(roundTrip.tree)).toEqual(linkAttrs(initial.tree));
			expect(await formatter.render(roundTrip.tree, context)).toBe(formatted);
			expect(formatted).toBe(
				syntax === Syntax.legacy ? "[fragment-link:shared]Visible **label**[/fragment-link]" : markup,
			);
		},
	);

	test("handles null catalog and lookup failures without crashing article parsing", async () => {
		const markIncomplete = jest.fn();
		const nullCatalogCtx = {
			getCatalog: () => null,
			fragment: new Set<string>(),
			markIncomplete,
		} as unknown as Parameters<typeof resolveFragmentLink>[0];
		expect(await resolveFragmentLink(nullCatalogCtx, "shared")).toEqual({ id: "shared" });

		const failingCtx = {
			getCatalog: () => ({
				name: "docs",
				articleScopes: new ArticleScopes(),
				customProviders: {
					fragmentProvider: {
						getArticle: async () => {
							throw new Error("disk error");
						},
					},
				},
			}),
			fragment: new Set<string>(),
			markIncomplete,
		} as unknown as Parameters<typeof resolveFragmentLink>[0];
		expect(await resolveFragmentLink(failingCtx, "shared")).toEqual({
			id: "shared",
			error: { reason: "unavailable", id: "shared", scopes: [] },
		});
		expect(markIncomplete).toHaveBeenCalledTimes(1);
	});
});
