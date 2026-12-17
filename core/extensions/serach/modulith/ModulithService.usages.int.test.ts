import { writeFileSync } from "node:fs";
import { join } from "node:path";
import getArticlesWithFragment from "@app/commands/elements/fragment/getArticlesWithFragment";
import getMaterialUsages from "@app/commands/elements/fragment/getMaterialUsages";
import TestContext from "@app/test/TestContext";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import ContextualCatalog from "@core/FileStructue/Catalog/ContextualCatalog";
import ResourceManager from "@core/Resource/ResourceManager";
import RouterPathProvider from "@core/RouterPath/RouterPathProvider";
import ArticleProvider from "@ext/articleProvider/logic/ArticleProvider";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import { ContentLanguage, resolveLanguage } from "@ext/localization/core/model/Language";
import { parseFragment } from "@ext/markdown/elements/fragment/logic/resolveFragment";
import SecurityRules from "@ext/security/logic/SecurityRules";
import type {
	MaterialReference,
	MaterialUsageEvent,
	MaterialUsageItem,
	MaterialUsageQuery,
} from "@ext/serach/Searcher";
import { sameMaterialIdentity } from "@ext/serach/Searcher";
import { UnavailableSearcher } from "@ext/serach/UnavailableSearcher";
// biome-ignore lint/style/noRestrictedImports: This integration test reuses the file-backed workspace-tools fixture.
import ToolsFixture, { git, md, SKELETON, TOOLS_NAME, writeFiles } from "@ext/workspaceTools/tests/toolsFixture";
import type { ModulithSearcher } from "./ModulithSearcher";
import { getArticleId } from "./parsing/getArticleId";
import type { SearchArticleParserOptions } from "./parsing/SearchArticleParser";
import { getValidCatalogItems } from "./utils/getValidCatalogItems";
import type { WorkspaceState } from "./WorkspaceState";

const sources = {
	...SKELETON,
	"fragments/shared.md": md("Shared", "Shared body"),
	"fragments/outer.md": md("Outer", '<fragment id="shared" />'),
};

const consumers = {
	"docs/.doc-root.yaml": "title: Docs\nsyntax: xml\n",
	"docs/main.md": md("Main", '<fragment id="local" />'),
	"docs/hidden.md": md("Hidden", '<fragment id="shared" type="workspace" />'),
	"docs/unscoped.md": md("Unscoped", '<fragment id="shared" />'),
	"docs/nested.md": md("Nested", '<fragment id="outer" type="workspace" />'),
	"docs/pruned.md": md("Pruned", '<fragment id="hidden-local" />'),
	"docs/.gramax/fragments/hidden-local.md": md("Hidden local", "Hidden local body"),
	"docs/.gramax/fragments/local.md": md("Local", "Local body"),
	"other/.doc-root.yaml": "title: Other\nsyntax: xml\n",
	"other/main.md": md("Other main", '<fragment id="local" />'),
	"other/.gramax/fragments/local.md": md("Other local", "Other body"),
	"cold/.doc-root.yaml": "title: Docs\nsyntax: xml\nhidden: true\nlanguage: ru\nsupportedLanguages: [ru, en, fr]\n",
	"cold/ru.md": md("Русский", '<fragment id="shared" type="workspace" />'),
	"cold/en/_index.md": md("English"),
	"cold/en/consumer.md": md("English consumer", '<fragment id="shared" />'),
	"cold/fr/_index.md": md("Français"),
	"cold/fr/consumer.md": md("French consumer", '<fragment id="shared" type="workspace" />'),
	"empty/.doc-root.yaml": "title: Empty\nsyntax: xml\n",
};

const collect = async (events: AsyncGenerator<MaterialUsageEvent>) => {
	const result: MaterialUsageEvent[] = [];
	for await (const event of events) result.push(event);
	return result;
};

const itemsOf = (events: MaterialUsageEvent[]): MaterialUsageItem[] =>
	events.flatMap((event) => (event.type === "catalog" ? event.items : []));

const deferred = () => {
	let resolve: () => void;
	const promise = new Promise<void>((done) => {
		resolve = done;
	});
	return { promise, resolve: () => resolve() };
};

describe("Material usages through shared search cache", () => {
	let fixture: ToolsFixture;
	let searcher: ModulithSearcher;
	const ctx = new TestContext();

	beforeEach(async () => {
		searcher = undefined;
		fixture = new ToolsFixture(sources, consumers);
		const app = await fixture.start(undefined, {}, "editor");
		searcher = app.searcherManager.getSearcher() as ModulithSearcher;
		Reflect.set(getArticlesWithFragment, "_app", app);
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

	const queryOf = async (id = "local", scope?: string): Promise<MaterialUsageQuery> => {
		const catalog = await fixture.current.getCatalog("docs", ctx);
		const resolved = await ArticleProvider.resolve(catalog, "fragment", id, scope);
		const selectionReference: MaterialReference = { kind: "fragment", id, lookedUpIn: catalog.name, scope };
		return {
			material: {
				kind: "fragment",
				owner: resolved.owner.name,
				path: resolved.article.ref.path.removeExtraSymbols.value,
			},
			selectionReference,
			workspacePath: fixture.current.path(),
			coverage: { type: "catalog", catalogName: catalog.name },
			ctx,
		};
	};

	const runtimeOf = () =>
		searcher.withMeasurement(async (service) => service.withMeasurement(async (runtime) => runtime));

	const workspaceQuery = async () => ({
		...(await queryOf("shared", "workspace")),
		coverage: { type: "workspace" as const },
	});

	const oracle = async (query: MaterialUsageQuery) => {
		const found: string[] = [];
		const readsMaterial = async (
			catalog: Awaited<ReturnType<typeof fixture.current.getCatalog>>,
			content: string,
			seen = new Set<string>(),
		): Promise<boolean> => {
			for (const tag of content.matchAll(/<fragment\b([^>]*)\/>/g)) {
				const id = /\bid="([^"]+)"/.exec(tag[1])?.[1];
				const scope = /\btype="([^"]+)"/.exec(tag[1])?.[1];
				const resolved = await ArticleProvider.resolve(catalog, "fragment", id, scope);
				if (!resolved) continue;
				const identity = {
					kind: "fragment" as const,
					owner: resolved.owner.name,
					path: resolved.article.ref.path.removeExtraSymbols.value,
				};
				if (sameMaterialIdentity(identity, query.material)) return true;
				const key = JSON.stringify(identity);
				if (seen.has(key)) continue;
				seen.add(key);
				if (await readsMaterial(resolved.owner as typeof catalog, await resolved.article.getContent(), seen))
					return true;
			}
			return false;
		};
		for (const name of fixture.current.getAllCatalogs().keys()) {
			const catalog = await fixture.current.getCatalog(name, query.ctx);
			if (!SecurityRules.canReadCatalog(query.ctx.user, catalog.perms, catalog.name)) continue;
			for (const article of getValidCatalogItems(catalog))
				if (await readsMaterial(catalog, await article.getContent())) found.push(article.ref.path.value);
		}
		return found.sort();
	};

	test("checks fragment and template consumers despite unavailable images attachments and diagram resources", async () => {
		const resources = [
			"![Unavailable local image](./unavailable.png)",
			"![Unavailable remote image](https://unavailable.test/image.png)",
			"[Unavailable attachment](./unavailable.pdf)",
			"[mermaid:./unavailable.mermaid]",
			"[plant-uml:./unavailable.puml]",
			"[drawio:./unavailable.drawio]",
		].join("\n\n");
		const diagram = `\n\n${resources}\n\n\`\`\`plant-uml\n@startuml\nA -> B\n@enduml\n\`\`\`\n\n[db-diagram:./diagrams/broken.yaml]`;
		await fixture.edit({
			"fragments/outer.md": md("Outer", `<fragment id="shared" />${diagram}`),
			"templates/diagram-template.md": md("Template", `<fragment id="shared" type="workspace" />${diagram}`),
		});
		writeFiles(fixture.workspace, {
			"docs/main.md": md("Direct", `${diagram}\n\n<fragment id="shared" type="workspace" />`),
			"docs/templated.md": md("Templated", "", "template: diagram-template\n"),
			"cold/templated.md": md("Later templated", "", "template: diagram-template\n"),
		});
		await fixture.current.refreshCatalog("docs");
		await fixture.current.refreshCatalog("cold");
		const runtime = await runtimeOf();
		const options = Reflect.get(runtime.sap, "_options") as SearchArticleParserOptions;
		jest.spyOn(options.parserContextFactory, "getDiagramRendererServerUrl").mockResolvedValue(
			"https://renderer.test",
		);
		const readDiagram = jest
			.spyOn(Object.getPrototypeOf(options.tablesManager), "readDiagram")
			.mockRejectedValue(new Error("DB diagram enrichment failed"));
		const readResource = jest
			.spyOn(ResourceManager.prototype, "getContent")
			.mockRejectedValue(new Error("Image attachment or diagram resource unavailable"));
		const checkResource = jest
			.spyOn(ResourceManager.prototype, "exists")
			.mockRejectedValue(new Error("Resource storage unavailable"));
		const parseAttachment = jest.spyOn(runtime.sap, "parseResourceArticles");
		const registerResource = jest.spyOn(ResourceManager.prototype, "set");
		const originalFetch = globalThis.fetch;
		const renderer = jest.fn(async () => {
			throw new Error("Remote image or diagram renderer unavailable");
		});
		Reflect.set(globalThis, "fetch", renderer);
		try {
			const query = await workspaceQuery();
			const { iterator } = await getMaterialUsages.do({ request: query, ctx });
			const events: MaterialUsageEvent[] = [];
			for await (const line of iterator) events.push(JSON.parse(line));
			expect(events.at(-1).type).toBe("complete");
			for (const path of ["docs/main.md", "docs/nested.md", "docs/templated.md", "cold/templated.md"])
				expect(itemsOf(events).map((item) => item.article.path)).toContain(path);
			expect(
				itemsOf(events).find((item) => item.article.path === "docs/templated.md").target.chain[0].material.kind,
			).toBe("template");
			expect(renderer).not.toHaveBeenCalled();
			expect(readDiagram).not.toHaveBeenCalled();
			const catalog = await fixture.current.getContextlessCatalog("docs");
			const template = await ArticleProvider.resolve(catalog, "template", "diagram-template", "workspace");
			const { iterator: templateIterator } = await getMaterialUsages.do({
				request: {
					...query,
					material: {
						kind: "template",
						owner: template.owner.name,
						path: template.article.ref.path.removeExtraSymbols.value,
					},
					selectionReference: {
						kind: "template",
						id: "diagram-template",
						scope: "workspace",
						lookedUpIn: catalog.name,
					},
				},
				ctx,
			});
			const templateEvents: MaterialUsageEvent[] = [];
			for await (const line of templateIterator) templateEvents.push(JSON.parse(line));
			expect(
				itemsOf(templateEvents)
					.map((item) => item.article.path)
					.sort(),
			).toEqual(["cold/templated.md", "docs/templated.md"]);
			expect(templateEvents.at(-1)).toEqual({ type: "complete", failedCatalogs: [] });
			for (const filename of [
				"unavailable.png",
				"unavailable.pdf",
				"unavailable.mermaid",
				"unavailable.puml",
				"unavailable.drawio",
			])
				expect(registerResource.mock.calls.some(([path]) => path.nameWithExtension === filename)).toBe(true);
			expect(readResource).not.toHaveBeenCalled();
			expect(checkResource).not.toHaveBeenCalled();
			expect(parseAttachment).not.toHaveBeenCalled();
			expect(renderer).not.toHaveBeenCalled();
			expect(readDiagram).not.toHaveBeenCalled();
			const resolved = await ArticleProvider.resolve(catalog, "fragment", "outer", "workspace");
			expect(resolved.article.parsedContent.peek()).toBeNull();
			readDiagram.mockResolvedValue(undefined);
			const normalContext = await options.parserContextFactory.fromArticle(
				resolved.article,
				resolved.owner,
				ctx.ui,
			);
			const normal = await parseFragment(resolved.article, normalContext);
			expect(readDiagram).toHaveBeenCalled();
			expect(resolved.article.parsedContent.peek()).toBe(normal);
			await collect(searcher.materialUsages(query));
			expect(resolved.article.parsedContent.peek()).toBe(normal);
		} finally {
			Reflect.set(globalThis, "fetch", originalFetch);
		}
	});

	test("upgrades persisted usage-only entries before fulltext reuse and then reuses fulltext for usages", async () => {
		const query = await queryOf();
		const first = await collect(searcher.materialUsages(query));
		const runtime = await runtimeOf();
		const recipe = await runtime.sap.recipe(runtime.resourceSearchEnabled, false, resolveLanguage());
		Reflect.get(runtime.caches, "_loaded").clear();
		const cache = await runtime.caches.cacheOf(fixture.current.path(), "docs", recipe);
		const catalog = await fixture.current.getContextlessCatalog("docs");
		const article = catalog.findItemByItemPath<Article>(new Path("docs/main.md"));
		const id = getArticleId(fixture.current.path(), article.logicPath);
		expect(cache.entries().get(id).value.capability).toBe("material-usages");
		const parse = jest.spyOn(runtime.sap, "createSearchArticle");
		await searcher.withMeasurement(async (service) => service.updateIndex({ force: true, catalogName: "docs" }));
		await searcher.withMeasurement(async (service) => service.waitForQuiescence());
		expect(parse.mock.calls.some((call) => call[3].ref.path.value === "docs/main.md")).toBe(true);
		expect(cache.entries().get(id).value.capability).toBe("fulltext");
		expect(cache.entries().get(id).value.itemsHash).toBeDefined();
		await runtime.caches.save(fixture.current.path(), catalog.name);
		Reflect.get(runtime.caches, "_loaded").clear();
		parse.mockClear();
		expect(await collect(searcher.materialUsages(query))).toEqual(first);
		expect(parse).not.toHaveBeenCalled();
	});

	test("matches an independent oracle across hidden cold catalogs and every language", async () => {
		const query = await workspaceQuery();
		const expected = await oracle(query);
		let failure: unknown;
		const events = await collect(searcher.materialUsages(query)).catch((error) => {
			failure = error;
			return [];
		});
		expect(failure).toBeUndefined();
		expect(
			itemsOf(events)
				.map((item) => item.article.path)
				.sort(),
		).toEqual(expected);
		expect(expected).toEqual([
			".workspace/tools/fragments/outer.md",
			"cold/en/consumer.md",
			"cold/fr/consumer.md",
			"cold/ru.md",
			"docs/hidden.md",
			"docs/nested.md",
			"docs/unscoped.md",
		]);
		expect(events.at(-1)).toEqual({ type: "complete", failedCatalogs: [] });
		expect(
			itemsOf(events)
				.filter((item) => item.catalog.name === "cold")
				.map((item) => item.article.language)
				.sort(),
		).toEqual(["en", "fr", "ru"]);
		const french = await collect(
			searcher.materialUsages({ ...query, ctx: new TestContext({ contentLanguage: ContentLanguage.fr }) }),
		);
		expect(itemsOf(french).map((item) => [item.article.path, item.article.language])).toEqual(
			itemsOf(events).map((item) => [item.article.path, item.article.language]),
		);
	});

	test("keeps successful portions after an expected catalog failure and continues to later catalogs", async () => {
		const query = await workspaceQuery();
		const getCatalog = fixture.current.getCatalog.bind(fixture.current);
		jest.spyOn(fixture.current, "getCatalog").mockImplementation(async (name, context) => {
			if (name === "other") throw new DefaultError("Expected unavailable catalog");
			return getCatalog(name, context);
		});
		const events = await collect(searcher.materialUsages(query));
		expect(itemsOf(events).some((item) => item.catalog.name === "docs")).toBe(true);
		expect(itemsOf(events).some((item) => item.catalog.name === "cold")).toBe(true);
		expect(events.at(-1)).toEqual(
			expect.objectContaining({
				type: "partial",
				failedCatalogs: [
					expect.objectContaining({
						name: "other",
						pathname: await fixture.current.getAllCatalogs().get("other").getPathname(),
					}),
				],
			}),
		);
	});

	test("includes an incomplete catalog once when its final snapshot also cannot be checked", async () => {
		const query = await queryOf();
		const catalog = await fixture.current.getContextlessCatalog("docs");
		jest.spyOn(catalog.findItemByItemPath<Article>(new Path("docs/main.md")), "getContent").mockRejectedValue(
			new Error("Article read failed"),
		);
		const events = searcher.materialUsages(query);
		expect((await events.next()).value).toMatchObject({ type: "catalog" });
		const base = fixture.current.getAllCatalogs().get("docs");
		const mainPathname = await catalog.getPathname(catalog.findItemByItemPath<Article>(new Path("docs/main.md")));
		jest.spyOn(fixture.current, "getCatalog").mockRejectedValueOnce(new DefaultError("Snapshot unavailable"));
		expect((await collect(events)).at(-1)).toMatchObject({
			type: "partial",
			failedCatalogs: [
				{
					name: "docs",
					pathname: await base.getPathname(),
					diagnostic: {
						reason: "content-unavailable",
						articles: [{ title: "Main", pathname: mainPathname }],
					},
					error: { message: "Snapshot unavailable" },
				},
			],
		});
	});

	test("continues checking usages through the command when another fragment is missing", async () => {
		const query = await queryOf();
		const catalog = await fixture.current.getContextlessCatalog("docs");
		const broken = catalog.findItemByItemPath<Article>(new Path("docs/unscoped.md"));
		await broken.updateContent('<fragment id="missing" />');
		const { iterator } = await getMaterialUsages.do({ request: query, ctx });
		const events: MaterialUsageEvent[] = [];
		for await (const line of iterator) events.push(JSON.parse(line));
		expect(itemsOf(events).map((item) => item.article.path)).toEqual(["docs/main.md"]);
		expect(events.at(-1)).toEqual({ type: "complete", failedCatalogs: [] });
	});

	test("reports catalog diagnostics through the command with the original serialized error", async () => {
		const query = await workspaceQuery();
		const getCatalog = fixture.current.getCatalog.bind(fixture.current);
		jest.spyOn(fixture.current, "getCatalog").mockImplementation(async (name, context) => {
			if (name === "other") throw new DefaultError("Expected unavailable catalog");
			return getCatalog(name, context);
		});
		const { iterator } = await getMaterialUsages.do({ request: query, ctx });
		const events: MaterialUsageEvent[] = [];
		for await (const line of iterator) events.push(JSON.parse(line));
		expect(itemsOf(events).some((item) => item.catalog.name === "docs")).toBe(true);
		expect(events.at(-1)).toMatchObject({
			type: "partial",
			failedCatalogs: [
				{
					name: "other",
					diagnostic: { reason: "catalog-unavailable" },
					error: { message: "Expected unavailable catalog" },
				},
			],
		});
		expect(events.at(-1)).not.toHaveProperty("error");
	});

	test("retains a global error when the selected material disappears during command coverage", async () => {
		const query = await queryOf();
		const { iterator } = await getMaterialUsages.do({ request: query, ctx });
		expect((await iterator.next()).value).toEqual(expect.stringContaining('"type":"catalog"'));
		await fixture.current.getFileProvider().delete(new Path("docs/.gramax/fragments/local.md"));
		await fixture.current.refreshCatalog("docs");
		const catalog = await fixture.current.getCatalog("docs", ctx);
		expect((await ArticleProvider.lookup(catalog, "fragment", "local")).resolved).toBeNull();
		const events: MaterialUsageEvent[] = [];
		for await (const line of iterator) events.push(JSON.parse(line));
		expect(events.at(-1)).toMatchObject({ type: "partial", error: expect.any(Object) });
	});

	test("names articles whose source cannot be read while retaining other usages", async () => {
		const query = await queryOf();
		const catalog = await fixture.current.getContextlessCatalog("docs");
		const article = catalog.findItemByItemPath<Article>(new Path("docs/main.md"));
		jest.spyOn(article, "getContent").mockRejectedValue(new Error("Article read failed"));
		const { iterator } = await getMaterialUsages.do({ request: query, ctx });
		const events: MaterialUsageEvent[] = [];
		for await (const line of iterator) events.push(JSON.parse(line));
		expect(events.at(-1)).toMatchObject({
			type: "partial",
			failedCatalogs: [
				{
					name: "docs",
					diagnostic: {
						reason: "content-unavailable",
						articles: [{ title: article.getTitle(), pathname: await catalog.getPathname(article) }],
					},
				},
			],
		});
	});

	test("omits content diagnostics for unreadable articles and catalog access revoked during coverage", async () => {
		const query = await queryOf();
		const catalog = await fixture.current.getContextlessCatalog("docs");
		await catalog
			.findItemByItemPath<Article>(new Path("docs/unscoped.md"))
			.updateContent('<fragment id="missing" />');
		const filter = jest
			.spyOn(SecurityRules.prototype, "getItemFilter")
			.mockReturnValue((article) => article.ref.path.value !== "docs/unscoped.md");
		const hidden = await getMaterialUsages.do({ request: query, ctx });
		const hiddenEvents: MaterialUsageEvent[] = [];
		for await (const line of hidden.iterator) hiddenEvents.push(JSON.parse(line));
		expect(hiddenEvents.at(-1)).toEqual({ type: "complete", failedCatalogs: [] });
		filter.mockRestore();
		const { iterator } = await getMaterialUsages.do({ request: query, ctx });
		await iterator.next();
		jest.spyOn(SecurityRules, "canReadCatalog").mockImplementation((_user, _permissions, name) => name !== "docs");
		const events: MaterialUsageEvent[] = [];
		for await (const line of iterator) events.push(JSON.parse(line));
		expect(events.at(-1)).toMatchObject({ type: "partial", failedCatalogs: [] });
		expect(JSON.stringify(events)).not.toContain("Unscoped");
	});

	test("reports changed catalog diagnostics through the command after a successful portion", async () => {
		const query = await queryOf();
		const { iterator } = await getMaterialUsages.do({ request: query, ctx });
		expect((await iterator.next()).value).toEqual(expect.stringContaining('"type":"catalog"'));
		const catalog = await fixture.current.getContextlessCatalog("docs");
		await catalog.findItemByItemPath<Article>(new Path("docs/main.md")).updateContent("Changed during coverage");
		const events: MaterialUsageEvent[] = [];
		for await (const line of iterator) events.push(JSON.parse(line));
		expect(events.at(-1)).toMatchObject({
			type: "partial",
			failedCatalogs: [
				{
					name: "docs",
					pathname: await catalog.getPathname(),
					diagnostic: { reason: "changed" },
				},
			],
		});
	});

	test("returns complete empty for zero available catalogs and omits unauthorized metadata", async () => {
		const local = await queryOf();
		jest.spyOn(SecurityRules, "canReadCatalog").mockImplementation((_user, _permissions, name) => name === "docs");
		const inaccessible = await collect(searcher.materialUsages(local));
		expect(inaccessible.filter((event) => event.type === "catalog").map((event) => event.catalog.name)).toEqual([
			"docs",
		]);
		jest.spyOn(fixture.current, "getAllCatalogs").mockReturnValue(new Map());
		expect(await collect(searcher.materialUsages({ ...local, coverage: { type: "workspace" } }))).toEqual([
			{ type: "complete", failedCatalogs: [] },
		]);
	});

	test("rejects a shared source whose owner is inaccessible through both usage entry points", async () => {
		const query = await workspaceQuery();
		jest.spyOn(SecurityRules, "canReadCatalog").mockImplementation((_user, _permissions, name) => name === "docs");
		await expect(getMaterialUsages.do({ request: query, ctx })).rejects.toBeInstanceOf(DefaultError);
		await expect(collect(searcher.materialUsages(query))).rejects.toBeInstanceOf(DefaultError);
	});

	test("reports partial when a source or membership changes after a successful portion", async () => {
		const query = await workspaceQuery();
		const events = searcher.materialUsages(query);
		let first = await events.next();
		while (first.done === false && first.value.type === "catalog" && first.value.catalog.name !== "docs")
			first = await events.next();
		expect(first.value).toEqual(
			expect.objectContaining({ type: "catalog", catalog: expect.objectContaining({ name: "docs" }) }),
		);
		const catalog = await fixture.current.getContextlessCatalog("docs");
		await catalog
			.findItemByItemPath<Article>(new Path("docs/unscoped.md"))
			.updateContent("Changed during coverage");
		expect((await collect(events)).at(-1).type).toBe("partial");
		expect((await collect(searcher.materialUsages(query))).at(-1).type).toBe("complete");
		const next = searcher.materialUsages(query);
		await next.next();
		const membership = new Map(fixture.current.getAllCatalogs());
		membership.delete("empty");
		jest.spyOn(fixture.current, "getAllCatalogs").mockReturnValue(membership);
		expect((await collect(next)).at(-1).type).toBe("partial");
	});

	test("restricts article coverage to its real path and language", async () => {
		const query = await workspaceQuery();
		const runtime = await runtimeOf();
		const parse = jest.spyOn(runtime.sap, "createSearchArticle");
		const coverage = {
			type: "article" as const,
			catalogName: "cold",
			articlePath: "cold/en/consumer.md",
			language: ContentLanguage.en,
		};
		const events = await collect(searcher.materialUsages({ ...query, coverage }));
		expect(itemsOf(events).map((item) => item.article.path)).toEqual(["cold/en/consumer.md"]);
		expect(events.at(-1).type).toBe("complete");
		expect(parse).toHaveBeenCalledTimes(1);
		await expect(
			collect(searcher.materialUsages({ ...query, coverage: { ...coverage, language: ContentLanguage.fr } })),
		).rejects.toBeInstanceOf(DefaultError);
		await expect(
			collect(searcher.materialUsages({ ...query, coverage: { ...coverage, articlePath: "docs/hidden.md" } })),
		).rejects.toBeInstanceOf(DefaultError);
	});

	test("guards the normal stream command and preserves UTF-8 target evidence", async () => {
		const query = await workspaceQuery();
		const request = getMaterialUsages.params(ctx, {}, JSON.stringify(query));
		const { iterator, mime } = await getMaterialUsages.do(request);
		expect(mime).toBe("application/x-ndjson");
		const events: MaterialUsageEvent[] = [];
		for await (const line of iterator) events.push(JSON.parse(line));
		expect(
			itemsOf(events)
				.map((item) => item.article.path)
				.sort(),
		).toEqual(await oracle(query));
		expect(itemsOf(events).find((item) => item.article.path === "cold/ru.md").article.title).toBe("Русский");
		expect(itemsOf(events).every((item) => sameMaterialIdentity(item.target.material, query.material))).toBe(true);
		expect(events.at(-1).type).toBe("complete");
		const toolsConsumer = itemsOf(events).find(
			(item) => item.article.path === ".workspace/tools/fragments/outer.md",
		);
		const route = RouterPathProvider.parsePath(toolsConsumer.article.pathname);
		const presenter = fixture.app.sitePresenterFactory.fromContext(
			await fixture.app.contextFactory.fromWeb({ language: "ru" }),
		);
		const page = await presenter.getArticlePageDataByPath(route.itemLogicPath);
		expect(page.articleProps.ref.path).toBe(toolsConsumer.article.path);
		expect(page.articleProps.errorCode).toBeNull();
		await expect(
			getMaterialUsages.do({ request: { ...query, workspacePath: "/stale" }, ctx }),
		).rejects.toBeInstanceOf(DefaultError);
		await expect(
			getMaterialUsages.do({ request: { ...query, material: { ...query.material, owner: "forged" } }, ctx }),
		).rejects.toBeInstanceOf(DefaultError);
		await expect(getMaterialUsages.do({ request: undefined, ctx })).rejects.toBeInstanceOf(DefaultError);
	});

	test("completes cold coverage when catalog hydration advances its indexing generation", async () => {
		const query = await workspaceQuery();
		const state = await searcher.withMeasurement(
			async (service) =>
				Reflect.get(service, "_getOrCreateState").call(service, fixture.current) as Promise<WorkspaceState>,
		);
		const getCatalog = fixture.current.getCatalog.bind(fixture.current);
		let loaded = false;
		jest.spyOn(fixture.current, "getCatalog").mockImplementation(async (name, context) => {
			const catalog = await getCatalog(name, context);
			if (name === "other" && !loaded) {
				loaded = true;
				state.resetIndexedCatalog(name);
			}
			return catalog;
		});
		const { iterator } = await getMaterialUsages.do({ request: query, ctx });
		const events: MaterialUsageEvent[] = [];
		for await (const line of iterator) events.push(JSON.parse(line));
		expect(events.at(-1).type).toBe("complete");
		expect(
			itemsOf(events)
				.map((item) => item.article.path)
				.sort(),
		).toEqual(await oracle(query));
	});

	test("uses normal article access filters while retaining the full shared catalog cache", async () => {
		const query = await queryOf();
		await collect(searcher.materialUsages(query));
		jest.spyOn(SecurityRules.prototype, "getItemFilter").mockReturnValue(
			(article) => article.ref.path.value !== "docs/main.md",
		);
		const result = await collect(searcher.materialUsages(query));
		expect(itemsOf(result)).toEqual([]);
		expect(result.at(-1).type).toBe("complete");
	});

	test("serializes expected failures after a successful command portion and propagates programmer errors", async () => {
		const query = await queryOf();
		const first = (await collect(searcher.materialUsages(query)))[0];
		jest.spyOn(searcher, "materialUsages").mockImplementation(async function* () {
			yield first;
			throw new DefaultError("Expected failure");
		});
		const expected = await getMaterialUsages.do({ request: query, ctx });
		const events: MaterialUsageEvent[] = [];
		for await (const line of expected.iterator) events.push(JSON.parse(line));
		expect(events[0]).toEqual(first);
		expect(events[1]).toEqual(
			expect.objectContaining({
				type: "partial",
				error: expect.objectContaining({ message: "Expected failure" }),
			}),
		);
		const cause = new TypeError("Programming error");
		jest.spyOn(searcher, "materialUsages").mockImplementation(async function* () {
			yield first;
			throw cause;
		});
		const unexpected = await getMaterialUsages.do({ request: query, ctx });
		await unexpected.iterator.next();
		await expect(unexpected.iterator.next()).rejects.toBe(cause);
	});

	test("rechecks local shadows across workspace consumers", async () => {
		const query = await workspaceQuery();
		await collect(searcher.materialUsages(query));
		writeFiles(fixture.workspace, { "cold/.gramax/fragments/shared.md": md("Shadow", "Local shadow") });
		const catalog = await fixture.current.getContextlessCatalog("cold");
		await catalog.customProviders.fragmentProvider.readArticles();
		const events = await collect(searcher.materialUsages(query));
		expect(
			itemsOf(events)
				.map((item) => item.article.path)
				.sort(),
		).toEqual(await oracle(query));
		expect(itemsOf(events).map((item) => item.article.path)).not.toContain("cold/en/consumer.md");
		expect(itemsOf(events).map((item) => item.article.path)).toContain("cold/fr/consumer.md");
		expect(events.at(-1).type).toBe("complete");
	});

	test("checks saved working branch edits and persisted cache entries on each opening", async () => {
		const query = await workspaceQuery();
		await collect(searcher.materialUsages(query));
		const root = join(fixture.workspace, "cold");
		git(root, "init -q -b master");
		git(root, "add .");
		git(root, 'commit -q -m "Initial branch"');
		git(root, "checkout -q -b usage-branch");
		writeFiles(fixture.workspace, {
			"cold/branch.md": md("Branch consumer", '<fragment id="shared" type="workspace" />'),
		});
		await fixture.current.refreshCatalog("cold");
		const cold = await fixture.current.getContextlessCatalog("cold");
		await cold.findItemByItemPath<Article>(new Path("cold/ru.md")).updateContent("Saved without usage");
		const runtime = await runtimeOf();
		Reflect.get(runtime.caches, "_loaded").clear();
		const actual = await collect(searcher.materialUsages(query));
		expect(
			itemsOf(actual)
				.map((item) => item.article.path)
				.sort(),
		).toEqual(await oracle(query));
		expect(itemsOf(actual).map((item) => item.article.path)).toContain("cold/branch.md");
		expect(itemsOf(actual).map((item) => item.article.path)).not.toContain("cold/ru.md");
		expect(actual.at(-1).type).toBe("complete");
	});

	test("resource lifecycle retries a failed shared cache load on the next opening", async () => {
		const query = await workspaceQuery();
		const { caches } = await runtimeOf();
		const read = Reflect.get(caches, "_read").bind(caches);
		jest.spyOn(caches as never as Record<string, typeof read>, "_read").mockImplementationOnce(async () => {
			throw new DefaultError("Expected cache load failure");
		});
		expect((await collect(searcher.materialUsages(query))).at(-1).type).toBe("partial");
		const retried = await collect(searcher.materialUsages(query));
		expect(retried.at(-1).type).toBe("complete");
		expect(
			itemsOf(retried)
				.map((item) => item.article.path)
				.sort(),
		).toEqual(await oracle(query));
	});

	test("resource lifecycle bounds real workspace openings beyond capacity and replays evicted parse data", async () => {
		for (let index = 0; index < 12; index++) {
			const name = `extra-${index}`;
			writeFiles(fixture.workspace, {
				[`${name}/.doc-root.yaml`]: `title: ${name}\nsyntax: xml\n`,
				[`${name}/main.md`]: md(name, '<fragment id="shared" type="workspace" />'),
			});
			expect(await fixture.current.reconcileCatalogFromDisk(name)).toBe("added");
		}
		const query = await workspaceQuery();
		const runtime = await runtimeOf();
		await runtime.localClient.update({ articles: [] });
		const storage = Reflect.get(runtime.caches, "_storage");
		const read = jest.spyOn(storage, "read");
		const parse = jest.spyOn(runtime.sap, "createSearchArticle");
		const first = await collect(searcher.materialUsages(query));
		expect(first.at(-1).type).toBe("complete");
		expect(
			itemsOf(first)
				.map((item) => item.article.path)
				.sort(),
		).toEqual(await oracle(query));
		parse.mockClear();
		read.mockClear();
		expect(await collect(searcher.materialUsages(query))).toEqual(first);
		expect(parse).not.toHaveBeenCalled();
		expect(read.mock.calls.length).toBe(32 * fixture.current.getAllCatalogs().size);
		expect(Reflect.get(runtime.caches, "_loaded").size).toBe(8);
		expect(Reflect.get(runtime.caches, "_files").size).toBe(8);
		for (const entry of Reflect.get(runtime.caches, "_loaded").values()) {
			expect(entry.readers).toBe(0);
			expect(entry.saves.size).toBe(0);
		}
		const folder = Reflect.get(runtime.caches, "_folderOf").call(runtime.caches, fixture.current.path(), "cold");
		expect(await storage.exists(folder)).toBe(true);
		await searcher.withMeasurement(async (service) => service.updateIndex({ force: true }));
		await searcher.withMeasurement(async (service) => service.waitForQuiescence());
		expect(await storage.exists(folder)).toBe(true);
		parse.mockClear();
		expect(await collect(searcher.materialUsages(query))).toEqual(first);
		expect(parse.mock.calls.map((call) => call[3].ref.path.value)).toEqual([]);
	});

	test("resource lifecycle retries dirty idle saves through normal indexing after storage recovery", async () => {
		for (let index = 0; index < 10; index++) {
			const name = `retry-${index}`;
			writeFiles(fixture.workspace, {
				[`${name}/.doc-root.yaml`]: `title: ${name}\nsyntax: xml\n`,
				[`${name}/main.md`]: md(name, '<fragment id="shared" type="workspace" />'),
			});
			await fixture.current.reconcileCatalogFromDisk(name);
		}
		const { caches, localClient } = await runtimeOf();
		await localClient.update({ articles: [] });
		const storage = Reflect.get(caches, "_storage");
		const write = storage.write.bind(storage);
		const failing = jest.spyOn(storage, "write").mockImplementation(async (path: Path, ...args) => {
			if (path.value.startsWith("parse-cache/")) throw new DefaultError("Expected transient storage failure");
			return write(path, ...args);
		});
		await searcher.withMeasurement(async (service) => {
			await service.updateIndex({ force: true });
			await service.waitForQuiescence();
			expect(Reflect.get(caches, "_loaded").size).toBe(8);
			failing.mockRestore();
			await expect(service.updateIndex({})).resolves.toBeUndefined();
			await service.waitForQuiescence();
			expect(service.getSearchHealth().phase).toBe("ready");
		});
		for (const entry of Reflect.get(caches, "_loaded").values()) {
			expect(entry.value.dirty).toBe(false);
			expect(entry.readers).toBe(0);
			expect(entry.saves.size).toBe(0);
		}
	});

	test("resource lifecycle reports partial at protected capacity and recovers on the next opening", async () => {
		const query = await workspaceQuery();
		const { caches } = await runtimeOf();
		const leases = [];
		for (let index = 0; index < 8; index++)
			leases.push(await caches.acquire("/other-workspace", `busy-${index}`, "r1"));
		const blocked = await collect(searcher.materialUsages(query));
		expect(blocked.at(-1).type).toBe("partial");
		await Promise.all(leases.map((lease) => lease.release()));
		const first = searcher.materialUsages(query);
		const portion = await first.next();
		expect(portion.value).toEqual(expect.objectContaining({ type: "catalog" }));
		await first.return();
		const retried = await collect(searcher.materialUsages(query));
		expect(retried.at(-1).type).toBe("complete");
		expect(
			itemsOf(retried)
				.map((item) => item.article.path)
				.sort(),
		).toEqual(await oracle(query));
		for (const entry of Reflect.get(caches, "_loaded").values()) expect(entry.readers).toBe(0);
	});

	test("resource lifecycle keeps indexing alive after an aborted usage parse and releases on parser failure", async () => {
		const query = await queryOf();
		const { sap, caches } = await runtimeOf();
		const entered = deferred();
		const proceed = deferred();
		const create = sap.createSearchArticle.bind(sap);
		const parse = jest.spyOn(sap, "createSearchArticle").mockImplementationOnce(async (...args) => {
			entered.resolve();
			await proceed.promise;
			return create(...args);
		});
		const controller = new AbortController();
		const cancelled = collect(searcher.materialUsages({ ...query, signal: controller.signal }));
		await entered.promise;
		const indexing = searcher.withMeasurement(async (service) =>
			service.updateIndex({ force: true, catalogName: "docs" }),
		);
		controller.abort();
		proceed.resolve();
		expect(await cancelled).toEqual([]);
		await indexing;
		await searcher.withMeasurement(async (service) => service.waitForQuiescence());
		expect((await collect(searcher.materialUsages(query))).at(-1).type).toBe("complete");
		const catalog = await fixture.current.getContextlessCatalog("docs");
		await catalog.findItemByItemPath<Article>(new Path("docs/main.md")).updateContent("Changed");
		parse.mockRejectedValueOnce(new DefaultError("Expected parse failure"));
		expect((await collect(searcher.materialUsages(query))).at(-1).type).toBe("partial");
		const recovered = await collect(searcher.materialUsages(query));
		expect(recovered.at(-1).type).toBe("complete");
		expect(itemsOf(recovered)).toEqual([]);
		for (const entry of Reflect.get(caches, "_loaded").values()) expect(entry.readers).toBe(0);
	});

	test("checks create move delete and branch A B A through saved catalog reloads", async () => {
		const query = await workspaceQuery();
		const root = join(fixture.workspace, "cold");
		git(root, "init -q -b master");
		git(root, "add .");
		git(root, 'commit -q -m "Branch A"');
		const check = async () => {
			await fixture.current.refreshCatalog("cold");
			const result = await collect(searcher.materialUsages(query));
			expect(result.at(-1).type).toBe("complete");
			expect(
				itemsOf(result)
					.map((item) => item.article.path)
					.sort(),
			).toEqual(await oracle(query));
			return itemsOf(result).map((item) => item.article.path);
		};
		const initial = await check();
		writeFiles(fixture.workspace, {
			"cold/created.md": md("Created", '<fragment id="shared" type="workspace" />'),
		});
		expect(await check()).toContain("cold/created.md");
		git(root, "add .");
		git(root, 'commit -q -m "Create consumer"');
		git(root, "checkout -q -b branch-b");
		git(root, "mv created.md moved.md");
		git(root, "add .");
		git(root, 'commit -q -m "Move consumer"');
		const moved = await check();
		expect(moved).toContain("cold/moved.md");
		expect(moved).not.toContain("cold/created.md");
		writeFiles(fixture.workspace, { "cold/moved.md": null });
		expect(await check()).toEqual(initial);
		git(root, "checkout -q -- moved.md");
		git(root, "checkout -q master");
		expect(await check()).toContain("cold/created.md");
		git(root, "checkout -q branch-b");
		expect(await check()).toContain("cold/moved.md");
		git(root, "checkout -q master");
		expect(await check()).not.toContain("cold/moved.md");
	});

	test("rechecks sync source edits rename deletion and recovery without parsing unrelated articles", async () => {
		const query = await workspaceQuery();
		const { sap } = await runtimeOf();
		const parse = jest.spyOn(sap, "createSearchArticle");
		await collect(searcher.materialUsages(query));
		parse.mockClear();
		await fixture.edit({ "fragments/outer.md": md("Outer", "Saved without a nested reference") });
		const saved = await collect(searcher.materialUsages(query));
		expect(saved.at(-1).type).toBe("complete");
		expect(itemsOf(saved).map((item) => item.article.path)).not.toContain("docs/nested.md");
		expect(parse.mock.calls.some((call) => call[3].ref.path.value === "other/main.md")).toBe(false);
		await fixture.edit({
			"fragments/outer.md": null,
			"fragments/renamed.md": md("Outer", '<fragment id="shared" />'),
		});
		expect((await collect(searcher.materialUsages(query))).at(-1).type).toBe("complete");
		await fixture.edit({
			"fragments/renamed.md": null,
			"fragments/outer.md": md("Outer", '<fragment id="shared" />'),
		});
		const restored = await collect(searcher.materialUsages(query));
		expect(restored.at(-1).type).toBe("complete");
		expect(
			itemsOf(restored)
				.map((item) => item.article.path)
				.sort(),
		).toEqual(await oracle(query));
		fixture.commit({ "fragments/outer.md": md("Outer", "Synchronized upstream content") }, "Sync source");
		await fixture.fetch();
		git(fixture.tools, "merge -q --ff-only FETCH_HEAD");
		const tools = await fixture.current.getContextlessCatalog(TOOLS_NAME);
		await tools.repo.events.emit("sync", { repo: tools.repo, isVersionChanged: true });
		await fixture.settle();
		const synced = await collect(searcher.materialUsages(query));
		expect(synced.at(-1).type).toBe("complete");
		expect(
			itemsOf(synced)
				.map((item) => item.article.path)
				.sort(),
		).toEqual(await oracle(query));
		expect(itemsOf(synced).map((item) => item.article.path)).not.toContain("docs/nested.md");
	});

	test("waits for queued catalog indexing and releases a cancelled waiting reader", async () => {
		const query = await queryOf();
		const state = await searcher.withMeasurement(
			async (service) =>
				Reflect.get(service, "_getOrCreateState").call(service, fixture.current) as Promise<WorkspaceState>,
		);
		const releaseFirst = await state.startCatalogIndexing("docs");
		const pending = state.startCatalogIndexing("docs");
		const controller = new AbortController();
		const cancelled = collect(searcher.materialUsages({ ...query, signal: controller.signal }));
		const successful = collect(searcher.materialUsages(query));
		controller.abort();
		releaseFirst();
		const releasePending = await pending;
		releasePending();
		expect(await cancelled).toEqual([]);
		expect((await successful).at(-1).type).toBe("complete");
		expect((await collect(searcher.materialUsages(query))).at(-1).type).toBe("complete");
	});

	test("retains hidden article dependencies when a contextual view filters results", async () => {
		const query = await queryOf();
		const runtime = await runtimeOf();
		const cacheOf = jest.spyOn(runtime.caches, "cacheOf");
		await collect(searcher.materialUsages(query));
		const cache = await cacheOf.mock.results[0].value;
		const catalog = await fixture.current.getContextlessCatalog("docs");
		const hidden = catalog.findItemByItemPath<Article>(new Path("docs/pruned.md"));
		const hiddenId = getArticleId(fixture.current.path(), hidden.logicPath);
		const before = cache.entries().get(hiddenId);
		expect(before).toBeDefined();
		const getItems = ContextualCatalog.prototype.getItems;
		jest.spyOn(ContextualCatalog.prototype, "getItems").mockImplementation(function (this: ContextualCatalog) {
			return getItems.call(this).filter((item) => item.ref.path.value !== "docs/pruned.md");
		});

		const result = await collect(searcher.materialUsages(query));

		expect(itemsOf(result).map((item) => item.article.path)).toEqual(["docs/main.md"]);
		expect(cache.entries().get(hiddenId)).toBe(before);
		expect(cache.dependentsOf(["docs/.gramax/fragments/hidden-local.md"])).toContain(hiddenId);
	});

	test("reuses one catalog cache and parsed entries on identical requests", async () => {
		const query = await queryOf();
		const runtime = await runtimeOf();
		const parse = jest.spyOn(runtime.sap, "createSearchArticle");
		const cacheOf = jest.spyOn(runtime.caches, "cacheOf");
		const first = await collect(searcher.materialUsages(query));
		const parsed = parse.mock.calls.length;
		const cache = await cacheOf.mock.results[0].value;
		const entries = cache.entries();
		const second = await collect(searcher.materialUsages(query));

		expect(parsed).toBeGreaterThan(0);
		expect(second).toEqual(first);
		expect(second.at(-1)).toEqual({ type: "complete", failedCatalogs: [] });
		expect(parse).toHaveBeenCalledTimes(parsed);
		expect(cacheOf.mock.results[1].value).toBe(cacheOf.mock.results[0].value);
		for (const [id, entry] of entries) expect(cache.entries().get(id)).toBe(entry);
	});

	test("lets another reader complete after cancellation and releases the shared lock", async () => {
		const query = await queryOf();
		const { sap } = await runtimeOf();
		const entered = deferred();
		const proceed = deferred();
		const create = sap.createSearchArticle.bind(sap);
		const parse = jest.spyOn(sap, "createSearchArticle").mockImplementationOnce(async (...args) => {
			entered.resolve();
			await proceed.promise;
			return create(...args);
		});
		const controller = new AbortController();
		const cancelled = collect(searcher.materialUsages({ ...query, signal: controller.signal }));
		await entered.promise;
		const active = collect(searcher.materialUsages(query));
		controller.abort();
		proceed.resolve();

		expect(await cancelled).toEqual([]);
		const result = await active;
		expect(itemsOf(result).map((item) => item.article.path)).toEqual(["docs/main.md"]);
		expect(result.at(-1).type).toBe("complete");
		const parsed = parse.mock.calls.length;
		expect(await collect(searcher.materialUsages(query))).toEqual(result);
		expect(parse).toHaveBeenCalledTimes(parsed);
	});

	test("rechecks a saved article on the next request and preserves the JSON deletion contract", async () => {
		const query = await queryOf();
		const { sap } = await runtimeOf();
		const parse = jest.spyOn(sap, "createSearchArticle");
		const first = await getArticlesWithFragment.do({ catalogName: "docs", fragmentId: "local", ctx });
		expect(first).toEqual([
			expect.objectContaining({ title: "Main", pathname: expect.stringContaining("/docs/main") }),
		]);
		expect(first[0].pathname).not.toContain("other");
		const parsed = parse.mock.calls.length;
		const catalog = await fixture.current.getContextlessCatalog("docs");
		const article = catalog.findItemByItemPath<Article>(new Path("docs/main.md"));
		await article.updateContent("Saved without a fragment");

		expect(itemsOf(await collect(searcher.materialUsages(query)))).toEqual([]);
		expect(parse).toHaveBeenCalledTimes(parsed + 1);
		await article.updateContent('<fragment id="local" />');
		expect(itemsOf(await collect(searcher.materialUsages(query))).map((item) => item.article.path)).toEqual([
			"docs/main.md",
		]);
	});

	test("matches workspace and unscoped aliases while keeping nested lookup evidence", async () => {
		const query = await queryOf("shared", "workspace");
		const result = itemsOf(await collect(searcher.materialUsages(query)));
		expect(result.map((item) => item.article.path).sort()).toEqual([
			"docs/hidden.md",
			"docs/nested.md",
			"docs/unscoped.md",
		]);
		const unscoped = result.find((item) => item.article.path === "docs/unscoped.md");
		expect(unscoped.target.selectionReference.scope).toBe("workspace");
		expect(unscoped.target.chain[0].reference.scope).toBeUndefined();
		const nested = result.find((item) => item.article.path === "docs/nested.md");
		expect(nested.target.chain.at(-1).reference.lookedUpIn).toBe(query.material.owner);
		expect(nested.target.chain.at(-1).reference.scope).toBeUndefined();
		expect(nested.target.chain.map((step) => step.reference.id)).toEqual(["outer", "shared"]);
		expect(result.every((item) => sameMaterialIdentity(item.target.material, query.material))).toBe(true);

		writeFiles(fixture.workspace, { "docs/.gramax/fragments/shared.md": md("Shadow", "Local shadow") });
		const catalog = await fixture.current.getContextlessCatalog("docs");
		await catalog.customProviders.fragmentProvider.readArticles();
		const shadow = await queryOf("shared");
		expect(sameMaterialIdentity(shadow.material, query.material)).toBe(false);
		expect(sameMaterialIdentity({ ...query.material, kind: "template" }, query.material)).toBe(false);
		expect(
			itemsOf(await collect(searcher.materialUsages(query)))
				.map((item) => item.article.path)
				.sort(),
		).toEqual(["docs/hidden.md", "docs/nested.md"]);
		expect(itemsOf(await collect(searcher.materialUsages(shadow))).map((item) => item.article.path)).toEqual([
			"docs/unscoped.md",
		]);
	});

	test("refreshes legacy entries whose fragment diagnostics are unknown", async () => {
		const query = await queryOf();
		const runtime = await runtimeOf();
		const cacheOf = jest.spyOn(runtime.caches, "cacheOf");
		const first = await collect(searcher.materialUsages(query));
		const cache = await cacheOf.mock.results[0].value;
		const catalog = await fixture.current.getContextlessCatalog("docs");
		const article = catalog.findItemByItemPath<Article>(new Path("docs/main.md"));
		const id = getArticleId(fixture.current.path(), article.logicPath);
		const value = { ...cache.entries().get(id).value };
		delete value.fragmentErrors;
		cache.put(id, value, { list: cache.dependenciesOf(id), complete: true });
		const parse = jest.spyOn(runtime.sap, "createSearchArticle");

		expect(await collect(searcher.materialUsages(query))).toEqual(first);
		expect(parse).toHaveBeenCalledTimes(1);
		expect(cache.entries().get(id).value.fragmentErrors).toEqual([]);
	});

	test("rejects incomplete JSON results and unsupported searchers through expected errors", async () => {
		const query = await queryOf();
		const catalog = await fixture.current.getContextlessCatalog("docs");
		jest.spyOn(catalog.findItemByItemPath<Article>(new Path("docs/main.md")), "getContent").mockRejectedValue(
			new Error("Article read failed"),
		);
		expect((await collect(searcher.materialUsages(query))).at(-1)).toMatchObject({
			type: "partial",
			failedCatalogs: [{ name: "docs", pathname: await catalog.getPathname() }],
		});
		await expect(
			getArticlesWithFragment.do({ catalogName: "docs", fragmentId: "local", ctx }),
		).rejects.toBeInstanceOf(DefaultError);
		jest.spyOn(fixture.app.searcherManager, "getSearcher").mockReturnValue(
			new UnavailableSearcher(new Error("unavailable")),
		);
		await expect(
			getArticlesWithFragment.do({ catalogName: "docs", fragmentId: "local", ctx }),
		).rejects.toBeInstanceOf(DefaultError);
	});

	test("rejects stale workspace and mismatched material selections", async () => {
		const query = await queryOf();
		await expect(
			collect(searcher.materialUsages({ ...query, workspacePath: "/elsewhere" })),
		).rejects.toBeInstanceOf(DefaultError);
		await expect(
			collect(searcher.materialUsages({ ...query, material: { ...query.material, owner: "other" } })),
		).rejects.toBeInstanceOf(DefaultError);
	});

	test("uses one extraction query and result contract for both material kinds", async () => {
		await fixture.edit({ "templates/shared.md": md("Shared template", '<fragment id="shared" />') });
		writeFiles(fixture.workspace, { "docs/templated.md": md("Templated", "", "template: shared\n") });
		await fixture.current.refreshCatalog("docs");
		const fragmentQuery = await workspaceQuery();
		const catalog = await fixture.current.getCatalog("docs", ctx);
		const resolved = await ArticleProvider.resolve(catalog, "template", "shared", "workspace");
		const templateQuery: MaterialUsageQuery = {
			...fragmentQuery,
			material: { kind: "template", owner: resolved.owner.name, path: resolved.article.ref.path.value },
			selectionReference: { kind: "template", id: "shared", scope: "workspace", lookedUpIn: "docs" },
		};
		const request = async (query: MaterialUsageQuery) => {
			const { iterator } = await getMaterialUsages.do({ request: query, ctx });
			const events: MaterialUsageEvent[] = [];
			for await (const line of iterator) events.push(JSON.parse(line));
			expect(events.at(-1).type).toBe("complete");
			return itemsOf(events);
		};
		const [fragments, templates] = await Promise.all([request(fragmentQuery), request(templateQuery)]);
		for (const [rows, query] of [
			[fragments, fragmentQuery],
			[templates, templateQuery],
		] as const) {
			const consumer = rows.find((item) => item.article.path === "docs/templated.md");
			expect(consumer.target.material).toEqual(query.material);
			expect(consumer.target.selectionReference).toEqual(query.selectionReference);
			expect(consumer.target.chain[0].material.kind).toBe("template");
		}
		const { sap, caches } = await runtimeOf();
		const parse = jest.spyOn(sap, "createSearchArticle");
		await Promise.all([request(fragmentQuery), request(templateQuery)]);
		expect(parse).not.toHaveBeenCalled();
		for (const entry of Reflect.get(caches, "_loaded").values()) expect(entry.readers).toBe(0);
	});
});

describe("Material usages resource lifecycle", () => {
	test("reuses twelve materials across six catalogs and two cycles after a saved edit", async () => {
		const toolFiles = { ...SKELETON };
		const files: Record<string, string> = {};
		const reference = (index: number) => `<fragment id="resource-${index}" type="workspace" />`;
		for (let index = 0; index < 6; index++) {
			toolFiles[`fragments/resource-${index}.md`] = md(
				`Fragment ${index}`,
				index === 1 ? reference(0) : `Body ${index}`,
			);
			toolFiles[`templates/resource-${index}.md`] = md(`Template ${index}`, index === 5 ? "" : reference(index));
		}
		for (let catalog = 0; catalog < 5; catalog++) {
			const name = `resource-${catalog}`;
			files[`${name}/.doc-root.yaml`] =
				`title: ${name}\nsyntax: xml\nlanguage: ru\nsupportedLanguages: [ru, en]\n`;
			files[`${name}/en/_index.md`] = md("English");
			for (const language of ["", "en/"])
				for (let index = 0; index < 6; index++) {
					files[`${name}/${language}fragment-${index}.md`] = md(
						`Fragment consumer ${index}`,
						reference(index),
					);
					files[`${name}/${language}template-${index}.md`] = md(
						`Template consumer ${index}`,
						"",
						`template: resource-${index}\n`,
					);
				}
		}
		const fixture = new ToolsFixture(toolFiles, files);
		const ctx = new TestContext();
		const app = await fixture.start(undefined, {}, "editor");
		const searcher = app.searcherManager.getSearcher() as ModulithSearcher;
		Reflect.set(getMaterialUsages, "_app", app);
		const runtime = await searcher.withMeasurement(async (service) =>
			service.withMeasurement(async (value) => value),
		);
		const samples: object[] = [];
		try {
			const catalog = await fixture.current.getCatalog("resource-0", ctx);
			const parse = jest.spyOn(runtime.sap, "createSearchArticle");
			const storage = Reflect.get(runtime.caches, "_storage");
			const read = jest.spyOn(storage, "read");
			const sample = (stage: string) => {
				const resident = [...Reflect.get(runtime.caches, "_loaded").values()];
				const entries = resident.flatMap((entry) => [...entry.value.entries().values()]);
				const counters = {
					parses: parse.mock.calls.length,
					storageReads: read.mock.calls.length,
					residentCatalogs: resident.length,
					entries: entries.length,
					payloadBytes: Buffer.byteLength(JSON.stringify(entries)),
					readers: resident.reduce((sum, entry) => sum + entry.readers, 0),
					pendingSaves: resident.reduce((sum, entry) => sum + entry.saves.size, 0),
				};
				for (const counter of Object.values(counters)) {
					expect(Number.isSafeInteger(counter)).toBe(true);
					expect(counter).toBeGreaterThanOrEqual(0);
				}
				expect(counters.residentCatalogs).toBeLessThanOrEqual(8);
				expect(counters.readers).toBe(0);
				expect(counters.pendingSaves).toBe(0);
				for (const entry of resident)
					for (const shard of Reflect.get(entry.value, "_shards"))
						for (const key of ["_readersOf", "_propReadersOf"])
							for (const bucket of Reflect.get(shard, key).values())
								expect(bucket.size).toBeGreaterThan(0);
				samples.push({ stage, counters, processMemoryBytes: process.memoryUsage() });
			};
			const expected = (kind: "fragment" | "template", index: number, edited: boolean) => {
				const paths: string[] = [];
				for (let owner = 0; owner < 5; owner++)
					for (const language of ["", "en/"]) {
						const base = `resource-${owner}/${language}`;
						if (kind === "template") paths.push(`${base}template-${index}.md`);
						else {
							if (!(edited && owner === 0 && language === "" && index === 0))
								paths.push(`${base}fragment-${index}.md`);
							if (index < 5) paths.push(`${base}template-${index}.md`);
							if (index === 0) paths.push(`${base}fragment-1.md`, `${base}template-1.md`);
						}
					}
				if (kind === "fragment" && index < 5) paths.push(`.workspace/tools/templates/resource-${index}.md`);
				if (kind === "fragment" && index === 0)
					paths.push(".workspace/tools/fragments/resource-1.md", ".workspace/tools/templates/resource-1.md");
				return paths.sort();
			};
			sample("before");
			for (let cycle = 0; cycle < 2; cycle++) {
				if (cycle === 1) {
					const item = catalog.findItemByItemPath<Article>(new Path("resource-0/fragment-0.md"));
					await item.updateContent("Saved consumer edit");
				}
				for (const kind of ["fragment", "template"] as const)
					for (let index = 0; index < 6; index++) {
						const resolved = await ArticleProvider.resolve(catalog, kind, `resource-${index}`, "workspace");
						const request: MaterialUsageQuery = {
							material: { kind, owner: resolved.owner.name, path: resolved.article.ref.path.value },
							selectionReference: {
								kind,
								id: `resource-${index}`,
								scope: "workspace",
								lookedUpIn: catalog.name,
							},
							workspacePath: fixture.current.path(),
							coverage: { type: "workspace" },
							ctx,
						};
						const execute = async () => {
							const { iterator } = await getMaterialUsages.do({ request, ctx });
							const events: MaterialUsageEvent[] = [];
							for await (const line of iterator) events.push(JSON.parse(line));
							expect(events.at(-1).type).toBe("complete");
							expect(
								itemsOf(events)
									.map((item) => item.article.path)
									.sort(),
							).toEqual(expected(kind, index, cycle === 1));
						};
						await execute();
						const parses = parse.mock.calls.length;
						const reads = read.mock.calls.length;
						await execute();
						expect(parse.mock.calls.length).toBe(parses);
						expect(read.mock.calls.length).toBe(reads);
						sample(`cycle-${cycle + 1}/${kind}-${index}/closed`);
					}
			}
			expect(fixture.current.getAllCatalogs().size).toBe(6);
			if (process.env.GX_MATERIAL_USAGE_EVIDENCE)
				writeFileSync(
					process.env.GX_MATERIAL_USAGE_EVIDENCE,
					JSON.stringify(
						{
							sourceHead: process.env.GX_MATERIAL_USAGE_SOURCE_HEAD,
							runtime: process.version,
							scenario: {
								materials: 12,
								catalogs: 6,
								cycles: 2,
								languages: ["ru", "en"],
								articleFiles:
									Object.keys(files).filter((path) => path.endsWith(".md")).length +
									Object.keys(toolFiles).filter((path) => path.endsWith(".md")).length,
								contentBytes:
									Buffer.byteLength(Object.values(files).join("")) +
									Buffer.byteLength(Object.values(toolFiles).join("")),
							},
							payload:
								"Complete CachedSearchArticle entries including search items, resources, fragmentErrors, materialChains and dependencies",
							samples,
						},
						null,
						2,
					),
				);
		} finally {
			jest.restoreAllMocks();
			await Promise.all([runtime.sap.terminate(), runtime.localClient.terminate()]);
			await fixture.dispose();
		}
	});
});
