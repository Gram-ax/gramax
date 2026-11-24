import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import { RwLock } from "@core/utils/rwlock";
import type MarkdownParser from "../../../extensions/markdown/core/Parser/Parser";
import type ParserContextFactory from "../../../extensions/markdown/core/Parser/ParserContext/ParserContextFactory";
import type Context from "../../Context/Context";
import Path from "../../FileProvider/Path/Path";
import type FileStructure from "../FileStructure";
import type { ItemRef } from "../Item/ItemRef";
import { ItemType } from "../Item/ItemType";
import { Article, type Content } from "./Article";
import parseContent from "./parseContent";
import { beginArticleWrite } from "./pendingArticleWrite";

/**
 * Fake article/catalog, same shape and spirit as SitePresenter.unit.test.ts's makeCatalog: real
 * enough for parseContent to run against, without DiskFileProvider or the native module this
 * sandbox cannot build. parsedContent is a *real* RwLockContainer — that lock's own read/write
 * ordering is not what's under test here, `beginArticleWrite`'s is.
 */
const makeArticle = (path: string, content: unknown = null) => {
	const parsedContent = RwLock.store(content);
	return {
		type: ItemType.article,
		props: { title: "Existing title" },
		ref: { path: { value: path } },
		parsedContent,
		getContent: async () => "raw markdown",
		beginParse: () => () => {},
		isParseStale: () => false,
	};
};

const CATALOG_NAME = "catalog";
const fakeCatalog = { name: CATALOG_NAME, props: { language: "ru" } } as unknown as ReadonlyCatalog;
const fakeCtx = { contentLanguage: "ru", user: null } as unknown as Context;
const fakeParserContextFactory = { fromArticle: async () => ({}) } as unknown as ParserContextFactory;
const makeFakeParser = (result: unknown, onParse?: () => void) =>
	({
		parse: async () => {
			onParse?.();
			return result;
		},
	}) as unknown as MarkdownParser;

const run = (article: ReturnType<typeof makeArticle>, parser: MarkdownParser) =>
	parseContent(article as unknown as Article, fakeCatalog, fakeCtx, parser, fakeParserContextFactory);

describe("parseContent awaits a pending write for the same article before trusting its cache", () => {
	test("a read with nothing pending answers from cache without waiting, same as before this existed", async () => {
		const article = makeArticle("first.md", "already parsed");

		await run(article, makeFakeParser("should not be used"));

		await expect(article.parsedContent.read()).resolves.toBe("already parsed");
	});

	test("a read waits for a write marked pending for the same (catalogName, articlePath), and then sees what it left", async () => {
		const article = makeArticle("first.md", "stale, pre-write content");
		let parseCalled = false;
		const parser = makeFakeParser("irrelevant — this article was already parsed once", () => {
			parseCalled = true;
		});

		const release = beginArticleWrite(CATALOG_NAME, "first.md");

		let readSettled = false;
		const read = run(article, parser).then(() => {
			readSettled = true;
		});

		await Promise.resolve();
		await Promise.resolve();
		expect(readSettled).toBe(false);

		// The write this read is waiting for: lands directly on parsedContent, the way
		// article/updateContent's own `await article.parsedContent.write(...)` does.
		await article.parsedContent.write(() => "written while the read was waiting");
		release();

		await read;

		expect(readSettled).toBe(true);
		expect(parseCalled).toBe(false);
		await expect(article.parsedContent.read()).resolves.toBe("written while the read was waiting");
	});

	test("a read waiting on a different article's pending write is not held up", async () => {
		const article = makeArticle("first.md", "unrelated write, first.md's own cache");

		const release = beginArticleWrite(CATALOG_NAME, "second.md");

		await run(article, makeFakeParser("should not be used"));

		await expect(article.parsedContent.read()).resolves.toBe("unrelated write, first.md's own cache");
		release();
	});
});

describe("parseContent and a parse marked stale", () => {
	const parsedArticle = async (cached: string) => {
		const target = new Article({
			ref: { path: new Path("stale.md"), storageId: "" } as ItemRef,
			parent: null,
			content: "raw markdown",
			props: { title: "Stale" },
			logicPath: "stale",
			fs: {} as FileStructure,
			lastModified: 0,
		});
		await target.parsedContent.write(() => cached as unknown as Content);
		return target;
	};
	const open = (target: Article, parser: MarkdownParser) =>
		parseContent(target, fakeCatalog, fakeCtx, parser, fakeParserContextFactory);

	test("stays readable, and the next parse replaces it", async () => {
		const target = await parsedArticle("before");

		target.markParseStale();

		expect(await target.parsedContent.read()).toBe("before");
		expect(await open(target, makeFakeParser("after"))).toBe("after");
		expect(await target.parsedContent.read()).toBe("after");
		expect(target.isParseStale()).toBe(false);
		expect(await open(target, makeFakeParser("not parsed again"))).toBe("after");
	});

	test("a mark that lands while the parse runs leaves the new parse stale", async () => {
		const target = await parsedArticle("before");
		target.markParseStale();

		await open(
			target,
			makeFakeParser("read before the change", () => target.markParseStale()),
		);

		expect(target.isParseStale()).toBe(true);
		expect(await open(target, makeFakeParser("after the change"))).toBe("after the change");
	});
});
