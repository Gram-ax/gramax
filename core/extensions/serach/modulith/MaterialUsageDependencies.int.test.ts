import getMaterialUsages from "@app/commands/elements/fragment/getMaterialUsages";
import TestContext from "@app/test/TestContext";
import { articleDependency, templateDependency } from "@core/ContentCache/Dependency";
import { snapshotOf } from "@core/ContentCache/WorkspaceFingerprints";
import Path from "@core/FileProvider/Path/Path";
import { Article } from "@core/FileStructue/Article/Article";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import ArticleProvider from "@ext/articleProvider/logic/ArticleProvider";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import UiLanguage, { resolveLanguage } from "@ext/localization/core/model/Language";
import ParseError from "@ext/markdown/core/Parser/Error/ParseError";
import type MarkdownParser from "@ext/markdown/core/Parser/Parser";
import {
	type MaterialIdentity,
	type MaterialUsageEvent,
	type MaterialUsageQuery,
	sameMaterialIdentity,
} from "@ext/serach/Searcher";
// biome-ignore lint/style/noRestrictedImports: This integration test reuses the file-backed workspace-tools fixture.
import ToolsFixture, { md, SKELETON, writeFiles } from "@ext/workspaceTools/tests/toolsFixture";
import type { ModulithSearcher } from "./ModulithSearcher";
import { getArticleId } from "./parsing/getArticleId";
import { getValidCatalogItems } from "./utils/getValidCatalogItems";

const sources = {
	...SKELETON,
	".doc-root.yaml": "title: Tools\nsyntax: xml\n",
	"templates/shared.md": md("Shared template", "Shared body"),
	"templates/empty.md": md("Empty template"),
	"fragments/shared.md": md("Shared fragment", "Fragment body"),
};

const consumers = {
	"docs/.doc-root.yaml": "title: Docs\nsyntax: xml\n",
	"docs/main.md": md("Main", "", "template: shared\n"),
	"docs/empty.md": md("Empty", "", "template: empty\n"),
	"shadow/.doc-root.yaml": "title: Shadow\nsyntax: xml\n",
	"shadow/main.md": md("Shadow consumer", "", "template: shared\n"),
	"shadow/.gramax/templates/shared.md": md("Local template", "Shared body"),
	"languages/.doc-root.yaml":
		"title: Languages\nsyntax: xml\nhidden: true\nlanguage: ru\nsupportedLanguages: [ru, en]\n",
	"languages/main.md": md("Русский", "", "template: shared\n"),
	"languages/en/_index.md": md("English"),
	"languages/en/main.md": md("English consumer", "", "template: shared\n"),
};

const itemsOf = (events: MaterialUsageEvent[]) =>
	events.flatMap((event) => (event.type === "catalog" ? event.items : []));
const pathsOf = (events: MaterialUsageEvent[]) =>
	itemsOf(events)
		.map((item) => item.article.path)
		.sort();

describe("Resolved material dependency usages", () => {
	let fixture: ToolsFixture;
	let searcher: ModulithSearcher;
	const ctx = new TestContext();

	beforeEach(async () => {
		searcher = undefined;
		fixture = new ToolsFixture(sources, consumers);
		const app = await fixture.start(undefined, {}, "editor");
		searcher = app.searcherManager.getSearcher() as ModulithSearcher;
		Reflect.set(getMaterialUsages, "_app", app);
	});

	afterEach(async () => {
		jest.restoreAllMocks();
		try {
			if (searcher) {
				const runtime = await runtimeOf();
				await Promise.all([runtime.sap.terminate(), runtime.localClient.terminate()]);
			}
		} finally {
			await fixture.dispose();
		}
	});

	const runtimeOf = () =>
		searcher.withMeasurement(async (service) => service.withMeasurement(async (runtime) => runtime));

	const queryOf = async (
		kind: MaterialIdentity["kind"] = "template",
		id = "shared",
		scope: string | undefined = "workspace",
		catalogName = "docs",
	): Promise<MaterialUsageQuery> => {
		const catalog = await fixture.current.getCatalog(catalogName, ctx);
		const resolved = await ArticleProvider.resolve(catalog, kind, id, scope);
		return {
			material: { kind, owner: resolved.owner.name, path: resolved.article.ref.path.removeExtraSymbols.value },
			selectionReference: { kind, id, scope, lookedUpIn: catalog.name },
			workspacePath: fixture.current.path(),
			coverage: { type: "workspace" },
			ctx,
		};
	};

	const collect = async (query: MaterialUsageQuery) => {
		const { iterator } = await getMaterialUsages.do({ request: query, ctx: query.ctx });
		const events: MaterialUsageEvent[] = [];
		for await (const line of iterator) events.push(JSON.parse(line));
		return events;
	};

	const setupChains = async () => {
		await fixture.edit({
			"fragments/outer.md": md("Outer", '<fragment id="shared" />'),
			"fragments/middle.md": md("Middle", '<fragment id="outer" />'),
			"templates/nested.md": md("Nested template", '<fragment id="outer" type="workspace" />'),
		});
		writeFiles(fixture.workspace, {
			"docs/nested.md": md(
				"Nested consumer",
				'<fragment id="middle" type="workspace" />\n\n<fragment id="middle" type="workspace" />',
			),
			"docs/templated.md": md("Template consumer", "", "template: nested\n"),
			"docs/explicit.md": md("Explicit", '<fragment id="shared" type="workspace" />'),
			"docs/shadow.md": md("Shadow", '<fragment id="shared" />'),
			"docs/.gramax/fragments/shared.md": md("Local shadow", "Local text"),
			"languages/en/nested.md": md("Nested English", "", "template: nested\n"),
			"languages/nested.md": md("Вложенный", '<fragment id="outer" type="workspace" />'),
		});
		await fixture.current.refreshCatalog("docs");
		await fixture.current.refreshCatalog("languages");
	};

	test.each(["before", "after"])(
		"keeps direct nested and template usages when another fragment is missing %s the valid reference",
		async (position) => {
			const references = ['<fragment id="missing" />', '<fragment id="shared" type="workspace" />'];
			if (position === "after") references.reverse();
			const body = references.join("\n\n");
			await fixture.edit({
				"fragments/outer.md": md("Outer", body),
				"templates/nested.md": md("Nested template", body),
			});
			writeFiles(fixture.workspace, {
				"docs/direct.md": md("Direct", body),
				"docs/nested.md": md("Nested", '<fragment id="outer" type="workspace" />'),
				"docs/templated.md": md("Templated", "", "template: nested\n"),
				"languages/unaffected.md": md("Unaffected", '<fragment id="shared" type="workspace" />'),
			});
			await fixture.current.refreshCatalog("docs");
			await fixture.current.refreshCatalog("languages");
			const fragmentQuery = await queryOf("fragment");
			const fragments = await collect(fragmentQuery);
			for (const path of ["docs/direct.md", "docs/nested.md", "docs/templated.md", "languages/unaffected.md"])
				expect(pathsOf(fragments)).toContain(path);
			expect(fragments.at(-1)).toEqual({ type: "complete", failedCatalogs: [] });
			expect(
				itemsOf(fragments)
					.find((item) => item.article.path === "docs/nested.md")
					.target.chain.map((step) => step.reference.id),
			).toEqual(["outer", "shared"]);
			const templates = await collect(await queryOf("template", "nested"));
			expect(pathsOf(templates)).toEqual(["docs/templated.md"]);
			expect(templates.at(-1)).toEqual({ type: "complete", failedCatalogs: [] });
			const article = await collect({
				...fragmentQuery,
				coverage: { type: "article", catalogName: "docs", articlePath: "docs/direct.md", language: "none" },
			});
			expect(pathsOf(article)).toEqual(["docs/direct.md"]);
			expect(article.at(-1)).toEqual({ type: "complete", failedCatalogs: [] });
			const runtime = await runtimeOf();
			const recipe = await runtime.sap.recipe(false, false, resolveLanguage());
			const cache = await runtime.caches.cacheOf(fixture.current.path(), "docs", recipe);
			const catalog = await fixture.current.getContextlessCatalog("docs");
			for (const path of ["docs/direct.md", "docs/nested.md", "docs/templated.md"]) {
				const article = catalog.findItemByItemPath<Article>(new Path(path));
				expect(cache.entries().has(getArticleId(fixture.current.path(), article.logicPath))).toBe(false);
			}
			Reflect.get(runtime.caches, "_loaded").clear();
			expect(await collect(fragmentQuery)).toEqual(fragments);
		},
	);

	test("keeps confirmed siblings and identities while reporting sources whose failed parse has no usable tree", async () => {
		const body = '<fragment id="malformed" type="workspace" />\n\n<fragment id="shared" type="workspace" />';
		await fixture.edit({
			"fragments/malformed.md": md("Malformed", "Malformed authored body"),
			"fragments/outer.md": md("Outer", body),
			"templates/nested.md": md("Nested template", body),
			"templates/malformed.md": md("Malformed template", "Malformed authored body"),
		});
		writeFiles(fixture.workspace, {
			"docs/direct.md": md("Direct", body),
			"docs/nested.md": md("Nested", '<fragment id="outer" type="workspace" />'),
			"docs/templated.md": md("Templated", "", "template: nested\n"),
			"docs/malformed.md": md("Malformed article", "Malformed authored body"),
			"docs/malformed-template.md": md("Malformed template consumer", "", "template: malformed\n"),
			"languages/unaffected.md": md("Unaffected", '<fragment id="shared" type="workspace" />'),
		});
		await fixture.current.refreshCatalog("docs");
		await fixture.current.refreshCatalog("languages");
		const runtime = await runtimeOf();
		const parser = Reflect.get(runtime.sap, "_options").parser as MarkdownParser;
		const parse = parser.parse.bind(parser);
		jest.spyOn(parser, "parse").mockImplementation(async (content, ...args) => {
			if (content.includes("Malformed authored body")) throw new ParseError(new Error("Malformed body"), content);
			return parse(content, ...args);
		});
		const fragments = await collect(await queryOf("fragment"));
		for (const path of ["docs/direct.md", "docs/nested.md", "docs/templated.md", "languages/unaffected.md"])
			expect(pathsOf(fragments)).toContain(path);
		expect(fragments.at(-1).type).toBe("partial");
		const templates = await collect(await queryOf("template", "malformed"));
		expect(pathsOf(templates)).toEqual(["docs/malformed-template.md"]);
		expect(templates.at(-1).type).toBe("partial");
		const malformed = await collect(await queryOf("fragment", "malformed"));
		expect(pathsOf(malformed)).toContain("docs/direct.md");
		expect(malformed.at(-1).type).toBe("partial");
		const query = await queryOf("fragment");
		const failedArticle = await collect({
			...query,
			coverage: { type: "article", catalogName: "docs", articlePath: "docs/malformed.md", language: "none" },
		});
		expect(pathsOf(failedArticle)).toEqual([]);
		expect(failedArticle.at(-1)).toMatchObject({
			type: "partial",
			failedCatalogs: [{ name: "docs", diagnostic: { reason: "content-unavailable" } }],
		});
		const failedNested = await collect({
			...query,
			coverage: { type: "article", catalogName: "docs", articlePath: "docs/direct.md", language: "none" },
		});
		expect(pathsOf(failedNested)).toEqual(["docs/direct.md"]);
		expect(failedNested.at(-1).type).toBe("partial");
	});

	test("revalidates uncached chains with missing siblings when a source changes during the pass", async () => {
		await setupChains();
		await fixture.edit({
			"fragments/outer.md": md("Outer", '<fragment id="missing" />\n\n<fragment id="shared" />'),
		});
		const query = await queryOf("fragment");
		const iterator = searcher.materialUsages(query);
		while (true) {
			const next = await iterator.next();
			if (next.done === true) break;
			if (next.value.type === "catalog" && next.value.catalog.name === "docs") break;
		}
		await fixture.edit({ "fragments/outer.md": md("Outer", '<fragment id="missing" />') });
		const remaining: MaterialUsageEvent[] = [];
		for await (const event of iterator) remaining.push(event);
		const docsPathname = await fixture.current.getAllCatalogs().get("docs").getPathname();
		expect(remaining.at(-1)).toMatchObject({
			type: "partial",
			failedCatalogs: expect.arrayContaining([
				{ name: "docs", title: "Docs", pathname: docsPathname, diagnostic: { reason: "changed" } },
			]),
		});
		const reopened = await collect(query);
		expect(pathsOf(reopened)).toEqual(["docs/explicit.md"]);
		expect(reopened.at(-1)).toEqual({ type: "complete", failedCatalogs: [] });
	});

	test("keeps a source read with different contents during one parse partial", async () => {
		await setupChains();
		const query = await queryOf("fragment");
		const catalog = await fixture.current.getContextlessCatalog("docs");
		const resolved = await ArticleProvider.resolve(catalog, "fragment", "shared", "workspace");
		const originalGetContent = Article.prototype.getContent;
		let changed = false;
		const spy = jest.spyOn(Article.prototype, "getContent").mockImplementation(async function (this: Article) {
			if (this.ref.path.compare(resolved.article.ref.path) && !changed) {
				changed = true;
				return "Changed during parsing";
			}
			return await originalGetContent.call(this);
		});
		try {
			const events = await collect(query);
			expect(pathsOf(events)).toContain("docs/explicit.md");
			expect(events.at(-1).type).toBe("partial");
			expect((await collect(query)).at(-1).type).toBe("complete");
		} finally {
			spy.mockRestore();
		}
	});

	const setupInlineChains = async () => {
		await fixture.edit({
			"fragments/outer-inline.md": md("Outer inline", '<fragment-link id="shared">Outer label</fragment-link>'),
			"fragments/through-inline.md": md("Through inline", '<fragment id="shared" />'),
			"fragments/inline-hop.md": md("Inline hop", '<fragment-link id="through-inline">Hop label</fragment-link>'),
			"templates/inline-template.md": md(
				"Inline template",
				'<fragment-link id="shared">Template label</fragment-link>',
			),
		});
		writeFiles(fixture.workspace, {
			"docs/inline.md": md("Inline direct", '<fragment-link id="shared">Direct label</fragment-link>'),
			"docs/inline-block.md": md("Inline in block", '<fragment id="outer-inline" type="workspace" />'),
			"docs/inline-transitive.md": md(
				"Inline transitive",
				'<fragment-link id="through-inline">Wrapper label</fragment-link>',
			),
			"docs/inline-nested.md": md("Inline nested", '<fragment-link id="inline-hop">Nested label</fragment-link>'),
			"docs/inline-template.md": md("Templated inline", "", "template: inline-template\n"),
			"shadow/inline.md": md("Local inline", '<fragment-link id="shared">Local label</fragment-link>'),
			"shadow/.gramax/fragments/shared.md": md("Local source", "Fragment body"),
		});
		await fixture.current.refreshCatalog("docs");
		await fixture.current.refreshCatalog("shadow");
	};

	const inlinePaths = [
		"docs/inline-block.md",
		"docs/inline-nested.md",
		"docs/inline-template.md",
		"docs/inline-transitive.md",
		"docs/inline.md",
	];

	test("returns direct and transitive inline fragment consumers through the normal stream", async () => {
		await setupInlineChains();
		const events = await collect(await queryOf("fragment"));
		expect(pathsOf(events).filter((path) => path.startsWith("docs/"))).toEqual(inlinePaths);
		expect(pathsOf(events)).not.toContain("shadow/inline.md");
		expect(events.at(-1).type).toBe("complete");
		const chains = new Map(itemsOf(events).map((item) => [item.article.path, item.target.chain]));
		expect(chains.get("docs/inline.md").map((step) => step.reference.id)).toEqual(["shared"]);
		expect(chains.get("docs/inline-block.md").map((step) => step.reference.id)).toEqual(["outer-inline", "shared"]);
		expect(chains.get("docs/inline-transitive.md").map((step) => step.reference.id)).toEqual([
			"through-inline",
			"shared",
		]);
		expect(chains.get("docs/inline-nested.md").map((step) => step.reference.id)).toEqual([
			"inline-hop",
			"through-inline",
			"shared",
		]);
		expect(chains.get("docs/inline-template.md").map((step) => [step.material.kind, step.reference.id])).toEqual([
			["template", "inline-template"],
			["fragment", "shared"],
		]);
		for (const chain of chains.values()) {
			for (const step of chain) {
				const catalog = await fixture.current.getContextlessCatalog(step.reference.lookedUpIn);
				const resolved = await ArticleProvider.resolve(
					catalog,
					step.reference.kind,
					step.reference.id,
					step.reference.scope,
				);
				expect(step.material).toEqual({
					kind: step.reference.kind,
					owner: resolved.owner.name,
					path: resolved.article.ref.path.removeExtraSymbols.value,
				});
			}
		}
	});

	test("replays inline chains from warm and persisted shared cache entries without reparsing", async () => {
		await setupInlineChains();
		const query = await queryOf("fragment");
		const expected = await collect(query);
		expect(pathsOf(expected).filter((path) => path.startsWith("docs/"))).toEqual(inlinePaths);
		const runtime = await runtimeOf();
		const parse = jest.spyOn(runtime.sap, "createSearchArticle");
		expect(await collect(query)).toEqual(expected);
		Reflect.get(runtime.caches, "_loaded").clear();
		expect(await collect(query)).toEqual(expected);
		expect(parse).not.toHaveBeenCalled();
	});

	test("shares inline evidence with ordinary full-text indexing while retaining only visible label text", async () => {
		await setupInlineChains();
		const query = { ...(await queryOf("fragment")), coverage: { type: "catalog" as const, catalogName: "docs" } };
		const runtime = await runtimeOf();
		await searcher.updateIndex({ force: true, catalogName: "docs" });
		await searcher.withMeasurement((service) => service.waitForQuiescence());
		const parse = jest.spyOn(runtime.sap, "createSearchArticle");
		const events = await collect(query);
		expect(pathsOf(events)).toEqual(inlinePaths);
		expect(events.at(-1).type).toBe("complete");
		expect(parse).not.toHaveBeenCalled();
		const recipe = await runtime.sap.recipe(runtime.resourceSearchEnabled, false, resolveLanguage());
		const cache = await runtime.caches.cacheOf(fixture.current.path(), "docs", recipe);
		const catalog = await fixture.current.getContextlessCatalog("docs");
		const article = catalog.findItemByItemPath<Article>(new Path("docs/inline.md"));
		const cached = cache.entries().get(getArticleId(fixture.current.path(), article.logicPath)).value;
		expect(cached.itemsHash).toBeDefined();
		const labelHits = await searcher.search({
			query: "Direct label",
			articleRefPaths: new Set(["docs/inline.md"]),
		});
		expect(labelHits.some((hit) => hit.type === "article" && hit.refPath === "docs/inline.md")).toBe(true);
		const bodyHits = await searcher.search({
			query: "Fragment body",
			articleRefPaths: new Set(["docs/inline.md"]),
		});
		expect(bodyHits.some((hit) => hit.type === "article" && hit.refPath === "docs/inline.md")).toBe(true);
	});

	test("rebuilds complete old inline dependency payloads with empty material chains", async () => {
		await setupInlineChains();
		const query = { ...(await queryOf("fragment")), coverage: { type: "catalog" as const, catalogName: "docs" } };
		await collect(query);
		const runtime = await runtimeOf();
		const recipe = await runtime.sap.recipe(runtime.resourceSearchEnabled, false, resolveLanguage());
		const catalog = await fixture.current.getContextlessCatalog("docs");
		const article = catalog.findItemByItemPath<Article>(new Path("docs/inline.md"));
		const id = getArticleId(fixture.current.path(), article.logicPath);
		const current = await runtime.caches.cacheOf(fixture.current.path(), "docs", recipe);
		const dependencies = current.dependenciesOf(id);
		expect(dependencies.some((dependency) => dependency.kind === "fragment")).toBe(true);
		const old = await runtime.caches.cacheOf(
			fixture.current.path(),
			"docs",
			recipe.replace(/search-article@\d+/, "search-article@3"),
		);
		old.put(
			id,
			{ title: "Inline direct", resources: [], fragmentErrors: [], materialChains: [] },
			{ list: dependencies, complete: true },
		);
		await runtime.caches.save(fixture.current.path(), "docs");
		Reflect.get(runtime.caches, "_loaded").clear();
		const parse = jest.spyOn(runtime.sap, "createSearchArticle");
		const events = await collect(query);
		expect(pathsOf(events)).toEqual(inlinePaths);
		expect(parse.mock.calls.some((call) => call[3].ref.path.value === "docs/inline.md")).toBe(true);
	});

	test("terminates inline dependency cycles and recovers after a saved source repair", async () => {
		await fixture.edit({
			"fragments/inline-a.md": md("Inline A", '<fragment-link id="inline-b">B label</fragment-link>'),
			"fragments/inline-b.md": md(
				"Inline B",
				'<fragment-link id="inline-a">A label</fragment-link>\n\n<fragment-link id="shared">Shared label</fragment-link>',
			),
		});
		writeFiles(fixture.workspace, {
			"docs/inline-cycle.md": md("Inline cycle", '<fragment-link id="inline-a">Cycle label</fragment-link>'),
		});
		await fixture.current.refreshCatalog("docs");
		const query = await queryOf("fragment");
		const cyclic = await collect(query);
		expect(pathsOf(cyclic)).toContain("docs/inline-cycle.md");
		expect(cyclic.at(-1).type).toBe("complete");
		await fixture.edit({
			"fragments/inline-b.md": md("Inline B", '<fragment-link id="shared">Shared label</fragment-link>'),
		});
		const repaired = await collect(await queryOf("fragment"));
		expect(pathsOf(repaired)).toContain("docs/inline-cycle.md");
		expect(repaired.at(-1).type).toBe("complete");
	});

	test.each(["read", "parse"])(
		"preserves visible full-text and sibling usages after an inline source %s failure",
		async (failure) => {
			await setupInlineChains();
			await fixture.edit({
				"fragments/broken-inline.md": md(
					"Broken inline",
					'Broken inline body\n\n<fragment-link id="shared">Shared label</fragment-link>',
				),
			});
			writeFiles(fixture.workspace, {
				"docs/broken-inline.md": md(
					"Broken consumer",
					'<fragment-link id="broken-inline">Broken label</fragment-link>',
				),
			});
			await fixture.current.refreshCatalog("docs");
			const query = {
				...(await queryOf("fragment")),
				coverage: { type: "catalog" as const, catalogName: "docs" },
			};
			const runtime = await runtimeOf();
			const catalog = await fixture.current.getContextlessCatalog("docs");
			const resolved = await ArticleProvider.resolve(catalog, "fragment", "broken-inline");
			const parser = Reflect.get(runtime.sap, "_options").parser as MarkdownParser;
			const parse = parser.parse.bind(parser);
			const fault =
				failure === "read"
					? jest
							.spyOn(resolved.article, "getContent")
							.mockRejectedValue(new Error("Inline source unavailable"))
					: jest.spyOn(parser, "parse").mockImplementation(async (content, ...args) => {
							if (content.includes("Broken inline body"))
								throw new ParseError(new Error("Malformed inline source"), content);
							return parse(content, ...args);
						});
			const partial = await collect(query);
			expect(pathsOf(partial)).toEqual(inlinePaths);
			expect(partial.at(-1).type).toBe("partial");
			const consumer = catalog.findItemByItemPath<Article>(new Path("docs/broken-inline.md"));
			const created = await runtime.sap.createSearchArticle(
				fixture.current.path(),
				fixture.current.getFileProvider(),
				catalog,
				consumer,
				false,
			);
			expect(JSON.stringify(created.searchArticle.items)).toContain("Broken label");
			expect(created.dependencies.complete).toBe(false);
			fault.mockRestore();
			const recovered = await collect(query);
			expect(pathsOf(recovered)).toEqual(["docs/broken-inline.md", ...inlinePaths]);
			expect(recovered.at(-1).type).toBe("complete");
		},
	);

	const oracle = async (query: MaterialUsageQuery) => {
		const found: string[] = [];
		const reads = async (catalog: ReadonlyCatalog, content: string, seen = new Set<string>()): Promise<boolean> => {
			for (const tag of content.matchAll(/<fragment\b([^>]*)\/>/g)) {
				const id = /\bid="([^"]+)"/.exec(tag[1])?.[1];
				const scope = /\btype="([^"]+)"/.exec(tag[1])?.[1];
				const resolved = await ArticleProvider.resolve(catalog, "fragment", id, scope);
				if (!resolved) continue;
				const identity: MaterialIdentity = {
					kind: "fragment",
					owner: resolved.owner.name,
					path: resolved.article.ref.path.removeExtraSymbols.value,
				};
				if (sameMaterialIdentity(query.material, identity)) return true;
				const key = JSON.stringify(identity);
				if (seen.has(key)) continue;
				seen.add(key);
				if (await reads(resolved.owner, await resolved.article.getContent(), seen)) return true;
			}
			return false;
		};
		for (const name of fixture.current.getAllCatalogs().keys()) {
			const catalog = await fixture.current.getContextlessCatalog(name);
			for (const article of getValidCatalogItems(catalog)) {
				if (query.material.kind === "template") {
					if (!article.props.template) continue;
					const resolved = await ArticleProvider.resolve(catalog, "template", article.props.template);
					if (
						resolved &&
						sameMaterialIdentity(query.material, {
							kind: "template",
							owner: resolved.owner.name,
							path: resolved.article.ref.path.removeExtraSymbols.value,
						})
					)
						found.push(article.ref.path.value);
				} else if (await reads(catalog, await article.getContent())) found.push(article.ref.path.value);
			}
		}
		return found.sort();
	};

	test("returns exact workspace template consumers through the normal stream command", async () => {
		const query = await queryOf();
		const events = await collect(query);
		expect(pathsOf(events)).toEqual(["docs/main.md", "languages/en/main.md", "languages/main.md"]);
		expect(events.at(-1).type).toBe("complete");
		expect(
			itemsOf(events)
				.map((item) => item.article.language)
				.sort(),
		).toEqual(["en", "none", "ru"]);
		for (const item of itemsOf(events)) {
			expect(item.target.chain).toEqual([
				{
					material: query.material,
					reference: { kind: "template", id: "shared", lookedUpIn: item.catalog.name },
				},
			]);
			expect(item.target.selectionReference.scope).toBe("workspace");
		}
		const local = await collect(await queryOf("template", "shared", "", "shadow"));
		expect(pathsOf(local)).toEqual(["shadow/main.md"]);
	});

	test("keeps empty template consumers and separates fragment and template kinds with equal ids", async () => {
		const empty = await collect(await queryOf("template", "empty"));
		expect(pathsOf(empty)).toEqual(["docs/empty.md"]);
		expect(empty.at(-1).type).toBe("complete");
		const fragment = await collect(await queryOf("fragment"));
		expect(pathsOf(fragment)).toEqual([]);
		expect(fragment.at(-1).type).toBe("complete");
	});

	test("finds the physical local template source and invalidates equal rendered text after edits", async () => {
		const catalog = await fixture.current.getContextlessCatalog("shadow");
		const template = await catalog.customProviders.templateProvider.getArticle("shared");
		expect(await snapshotOf(fixture.current).article(template.ref.path)).toBe(template);
		const query = await queryOf("template", "shared", "", "shadow");
		await collect(query);
		const { sap } = await runtimeOf();
		const parse = jest.spyOn(sap, "createSearchArticle");
		await template.updateContent("Changed template body");
		const events = await collect(query);
		expect(pathsOf(events)).toEqual(["shadow/main.md"]);
		expect(events.at(-1).type).toBe("complete");
		expect(parse.mock.calls.some((call) => call[3].ref.path.value === "shadow/main.md")).toBe(true);
	});

	test("revalidates template content, local priority, deletion and recreation on each opening", async () => {
		let query = await queryOf();
		await collect(query);
		await fixture.edit({ "templates/shared.md": md("Shared template", "Changed shared body") });
		query = await queryOf();
		expect((await collect(query)).at(-1).type).toBe("complete");
		writeFiles(fixture.workspace, { "docs/.gramax/templates/shared.md": md("Local", "Changed shared body") });
		const catalog = await fixture.current.getContextlessCatalog("docs");
		await catalog.customProviders.templateProvider.readArticles();
		expect(pathsOf(await collect(query))).toEqual(["languages/en/main.md", "languages/main.md"]);
		writeFiles(fixture.workspace, { "docs/.gramax/templates/shared.md": null });
		await catalog.customProviders.templateProvider.readArticles();
		expect(pathsOf(await collect(query))).toContain("docs/main.md");
	});

	test("reuses persisted template evidence and rebuilds old recipe and legacy payload entries", async () => {
		const query = await queryOf();
		const expected = await collect(query);
		const runtime = await runtimeOf();
		const parse = jest.spyOn(runtime.sap, "createSearchArticle");
		Reflect.get(runtime.caches, "_loaded").clear();
		expect(await collect(query)).toEqual(expected);
		expect(parse).not.toHaveBeenCalled();
		const recipe = await runtime.sap.recipe(false, false, UiLanguage.ru);
		const catalog = await fixture.current.getContextlessCatalog("docs");
		const article = catalog.findItemByItemPath<Article>(new Path("docs/main.md"));
		const resolved = await ArticleProvider.resolve(catalog, "template", "shared");
		const cache = await runtime.caches.cacheOf(fixture.current.path(), "docs", recipe);
		cache.put(
			getArticleId(fixture.current.path(), article.logicPath),
			{ title: "Legacy", resources: [], fragmentErrors: [] },
			{
				list: [
					articleDependency(article, await article.getContent()),
					templateDependency(catalog, "shared", resolved),
				],
				complete: true,
			},
		);
		await runtime.caches.save(fixture.current.path(), "docs");
		expect(await collect(query)).toEqual(expected);
		expect(parse.mock.calls.some((call) => call[3].ref.path.value === "docs/main.md")).toBe(true);
		parse.mockClear();
		const old = await runtime.caches.cacheOf(
			fixture.current.path(),
			"docs",
			recipe.replace(/search-article@\d+/, "search-article@2"),
		);
		old.put(
			getArticleId(fixture.current.path(), article.logicPath),
			{ title: "Legacy", resources: [] },
			{ list: [], complete: true },
		);
		await runtime.caches.save(fixture.current.path(), "docs");
		Reflect.get(runtime.caches, "_loaded").clear();
		expect(await collect(query)).toEqual(expected);
		expect(parse).toHaveBeenCalled();
	});

	test("reports partial for unavailable template resolution and retries it on the next opening", async () => {
		const query = await queryOf();
		const lookup = ArticleProvider.lookup;
		const resolve = jest
			.spyOn(ArticleProvider, "lookup")
			.mockImplementation(async (catalog, kind, id, ...args) =>
				catalog.name === "languages" && kind === "template"
					? { resolved: null, unavailable: ["workspace"] }
					: lookup(catalog, kind, id, ...args),
			);
		const events = await collect(query);
		expect(pathsOf(events)).toEqual(["docs/main.md"]);
		expect(events.at(-1).type).toBe("partial");
		resolve.mockRestore();
		expect(pathsOf(await collect(query))).toEqual(["docs/main.md", "languages/en/main.md", "languages/main.md"]);
		expect((await collect(query)).at(-1).type).toBe("complete");
	});

	test("preserves confirmed outer chains for nested fragments and template fragments", async () => {
		await setupChains();
		const query = await queryOf("fragment");
		const expected = await oracle(query);
		const events = await collect(query);
		expect(pathsOf(events)).toEqual(expected);
		expect(expected).toEqual([
			".workspace/tools/fragments/middle.md",
			".workspace/tools/fragments/outer.md",
			".workspace/tools/templates/nested.md",
			"docs/explicit.md",
			"docs/nested.md",
			"docs/templated.md",
			"languages/en/nested.md",
			"languages/nested.md",
		]);
		expect(events.at(-1).type).toBe("complete");
		const nested = itemsOf(events).find((item) => item.article.path === "docs/nested.md");
		expect(nested.target.chain.map((step) => step.reference.id)).toEqual(["middle", "outer", "shared"]);
		expect(nested.target.chain.map((step) => step.reference.lookedUpIn)).toEqual([
			"docs",
			nested.target.chain[0].material.owner,
			nested.target.chain[1].material.owner,
		]);
		for (const item of itemsOf(events)) {
			for (const step of item.target.chain) {
				const catalog = await fixture.current.getContextlessCatalog(step.reference.lookedUpIn);
				const resolved = await ArticleProvider.resolve(
					catalog,
					step.reference.kind,
					step.reference.id,
					step.reference.scope,
				);
				expect(step.material).toEqual({
					kind: step.reference.kind,
					owner: resolved.owner.name,
					path: resolved.article.ref.path.removeExtraSymbols.value,
				});
			}
		}
		expect(nested.target.chain.map((step) => step.reference.scope)).toEqual(["workspace", undefined, undefined]);
		expect(nested.target.chain.at(-1).material).toEqual(query.material);
		const templated = itemsOf(events).find((item) => item.article.path === "docs/templated.md");
		expect(templated.target.chain.map((step) => [step.material.kind, step.reference.id])).toEqual([
			["template", "nested"],
			["fragment", "outer"],
			["fragment", "shared"],
		]);
		expect(itemsOf(events).filter((item) => item.article.path === "docs/nested.md")).toHaveLength(1);
		const templateQuery = await queryOf("template", "nested");
		expect(pathsOf(await collect(templateQuery))).toEqual(await oracle(templateQuery));
	});

	test("replays both transitive chains from persisted search entries without reparsing", async () => {
		await setupChains();
		const query = await queryOf("fragment");
		const expected = await collect(query);
		const runtime = await runtimeOf();
		const parse = jest.spyOn(runtime.sap, "createSearchArticle");
		expect(await collect(query)).toEqual(expected);
		Reflect.get(runtime.caches, "_loaded").clear();
		expect(await collect(query)).toEqual(expected);
		expect(parse).not.toHaveBeenCalled();
		expect(itemsOf(expected).find((item) => item.article.path === "docs/templated.md").target.chain).toHaveLength(
			3,
		);
	});

	test("matches fresh and warm independent oracles after saved transitive source edits", async () => {
		await setupChains();
		let query = await queryOf("fragment");
		expect(pathsOf(await collect(query))).toEqual(await oracle(query));
		await fixture.edit({ "fragments/outer.md": md("Outer", "Saved without an inner usage") });
		query = await queryOf("fragment");
		const expected = await oracle(query);
		expect(expected).toEqual(["docs/explicit.md"]);
		const cold = await collect(query);
		expect(pathsOf(cold)).toEqual(expected);
		expect(cold.at(-1).type).toBe("complete");
		expect(await collect(query)).toEqual(cold);
	});

	test("keeps valid leaves beside cyclic chains and rechecks after the source is repaired", async () => {
		await setupChains();
		await fixture.edit({
			"fragments/outer.md": md("Outer", '<fragment id="middle" />\n\n<fragment id="shared" />'),
		});
		const query = await queryOf("fragment");
		const events = await collect(query);
		expect(events.at(-1).type).toBe("complete");
		expect(pathsOf(events)).toEqual(await oracle(query));
		expect(pathsOf(events)).toContain("docs/nested.md");
		expect((await collect(query)).at(-1).type).toBe("complete");
		await fixture.edit({ "fragments/outer.md": md("Outer", '<fragment id="shared" />') });
		const repaired = await queryOf("fragment");
		expect(pathsOf(await collect(repaired))).toEqual(await oracle(repaired));
		expect((await collect(repaired)).at(-1).type).toBe("complete");
	});

	test("keeps unavailable intermediates partial and tolerates missing authored references", async () => {
		await setupChains();
		const query = await queryOf("fragment");
		const lookup = ArticleProvider.lookup;
		const failure = jest
			.spyOn(ArticleProvider, "lookup")
			.mockImplementation(async (catalog, kind, id, ...args) =>
				kind === "fragment" && id === "outer"
					? { resolved: null, unavailable: ["workspace"] }
					: lookup(catalog, kind, id, ...args),
			);
		expect((await collect(query)).at(-1).type).toBe("partial");
		failure.mockRestore();
		expect((await collect(query)).at(-1).type).toBe("complete");
		await fixture.edit({ "fragments/outer.md": null });
		const missingQuery = await queryOf("fragment");
		expect((await collect(missingQuery)).at(-1).type).toBe("complete");
		await fixture.edit({ "fragments/outer.md": md("Outer", '<fragment id="shared" />') });
		expect((await collect(await queryOf("fragment"))).at(-1).type).toBe("complete");
	});

	test("detects a template source change after its consumer portion and rechecks on reopening", async () => {
		const query = await queryOf();
		const iterator = searcher.materialUsages(query);
		while (true) {
			const next = await iterator.next();
			if (next.done === true) break;
			if (next.value.type === "catalog" && next.value.catalog.name === "docs") break;
		}
		await fixture.edit({ "templates/shared.md": md("Shared template", "Changed under the current pass") });
		const remaining: MaterialUsageEvent[] = [];
		for await (const event of iterator) remaining.push(event);
		expect(remaining.at(-1).type).toBe("partial");
		expect((await collect(await queryOf())).at(-1).type).toBe("complete");
	});

	test("keeps concurrent fragment and template requests independent in the same cache owner", async () => {
		await setupChains();
		const fragment = await queryOf("fragment");
		const template = await queryOf("template", "nested");
		const [fragmentEvents, templateEvents] = await Promise.all([collect(fragment), collect(template)]);
		expect(pathsOf(fragmentEvents)).toEqual(await oracle(fragment));
		expect(pathsOf(templateEvents)).toEqual(await oracle(template));
		expect(fragmentEvents.at(-1).type).toBe("complete");
		expect(templateEvents.at(-1).type).toBe("complete");
		expect(itemsOf(fragmentEvents).every((item) => item.target.material.kind === "fragment")).toBe(true);
		expect(itemsOf(templateEvents).every((item) => item.target.material.kind === "template")).toBe(true);
	});

	test("preserves Unicode and URL separators in canonical sources and lookup evidence across replay", async () => {
		const id = "общий # % &";
		await fixture.edit({ [`fragments/${id}.md`]: md("Общий", "Unicode source") });
		writeFiles(fixture.workspace, {
			"docs/unicode.md": md("Потребитель", `<fragment id="${id}" type="workspace" />`),
		});
		await fixture.current.refreshCatalog("docs");
		const query = await queryOf("fragment", id);
		const events = await collect(query);
		expect(pathsOf(events)).toEqual(["docs/unicode.md"]);
		expect(events.at(-1).type).toBe("complete");
		const target = itemsOf(events)[0].target;
		const encoded = new URLSearchParams({ materialUsage: JSON.stringify(target) }).toString();
		expect(JSON.parse(new URLSearchParams(encoded).get("materialUsage"))).toEqual(target);
		expect(target.chain[0].reference.id).toBe(id);
		expect(target.chain[0].material).toEqual(query.material);
		Reflect.get((await runtimeOf()).caches, "_loaded").clear();
		expect(await collect(query)).toEqual(events);
	});

	test("replaces an equal-text template source by canonical path after a move", async () => {
		const before = await queryOf();
		await collect(before);
		await fixture.edit({
			"templates/shared.md": null,
			"templates/moved/shared.md": md("Shared template", "Shared body"),
		});
		await expect(collect(before)).rejects.toBeInstanceOf(DefaultError);
		const moved = await queryOf();
		expect(moved.material.path).toContain("/templates/moved/shared.md");
		expect(sameMaterialIdentity(before.material, moved.material)).toBe(false);
		const events = await collect(moved);
		expect(pathsOf(events)).toEqual(await oracle(moved));
		expect(events.at(-1).type).toBe("complete");
		expect(
			itemsOf(events).every((item) => sameMaterialIdentity(item.target.chain[0].material, moved.material)),
		).toBe(true);
	});

	test("continues other template consumers while an unrelated template is missing", async () => {
		writeFiles(fixture.workspace, { "docs/missing.md": md("Missing template", "", "template: later\n") });
		await fixture.current.refreshCatalog("docs");
		const query = await queryOf();
		const missing = await collect(query);
		expect(pathsOf(missing)).toContain("docs/main.md");
		expect(missing.at(-1).type).toBe("complete");
		await fixture.edit({ "templates/later.md": md("Later", "Now available") });
		expect((await collect(query)).at(-1).type).toBe("complete");
	});

	test("reads transitive usage evidence built by ordinary full-text indexing", async () => {
		await setupChains();
		const query = { ...(await queryOf("fragment")), coverage: { type: "catalog" as const, catalogName: "docs" } };
		const runtime = await runtimeOf();
		await searcher.updateIndex({ force: true, catalogName: "docs" });
		await searcher.withMeasurement((service) => service.waitForQuiescence());
		const parse = jest.spyOn(runtime.sap, "createSearchArticle");
		const events = await collect(query);
		expect(pathsOf(events)).toEqual(["docs/explicit.md", "docs/nested.md", "docs/templated.md"]);
		expect(itemsOf(events).find((item) => item.article.path === "docs/templated.md").target.chain).toHaveLength(3);
		expect(events.at(-1).type).toBe("complete");
		expect(parse.mock.calls.map((call) => call[3].ref.path.value)).toEqual([]);
	});
});
