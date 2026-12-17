/**
 * @jest-environment node
 */
import type FileProvider from "@core/FileProvider/model/FileProvider";
import { TENANT_NAME } from "@ext/serach/modulith/consts";
import { createSearchService } from "@ext/serach/modulith/createSearchService";
import { createSearchTokenizer } from "@ext/serach/modulith/createSearchTokenizer";
import { SqliteArticlePayloads } from "@ext/serach/modulith/sqlite/SqliteArticlePayloads";
import {
	FsCommitableArticleStorageProvider,
	FsCommitableSimpleArticleStorage,
} from "@ics/article-search/article/storage/fs";
import { ArticleIndex, type IndexingArticle } from "@ics/article-search/data/index";
import { MemoryFsProvider } from "@ics/article-search/fs";
import { createSqliteIndex } from "@ics/article-search-sqlite";
import { WasmSqliteDriver } from "./WasmSqliteDriver";

const entry = (id: string, text: string, order: number, parentId: string | null = null, metadata?: object) => ({
	id,
	text,
	order,
	parentId,
	isTitle: order === 0,
	metadata,
});

const article = (id: string, title: string, body: string, metadata?: object) => {
	const rootId = `${id}-root`;
	const entries = [entry(rootId, title, 0), entry(`${id}-body`, body, 1, rootId, metadata)];
	return { id, items: { rootId, entries, ids: new Set(entries.map((e) => e.id)) } } as unknown as IndexingArticle;
};

const openIndex = async () => {
	const { default: sqlite3InitModule } = await import("@sqlite.org/sqlite-wasm");
	const sqlite3 = await sqlite3InitModule();
	const driver = new WasmSqliteDriver(new sqlite3.oo1.DB(":memory:"), sqlite3.capi);
	return { driver, index: createSqliteIndex(driver, createSearchTokenizer()) };
};

const openDriver = async () => (await openIndex()).driver;

describe("The search index over SQLite in WASM", () => {
	test("keeps writes in a transaction until the commit", async () => {
		const { driver, index } = await openIndex();

		index.putArticle(article("a", "Заголовок", "Текст статьи"));
		expect(driver.inTransaction).toBe(true);

		await index.commit();
		expect(driver.inTransaction).toBe(false);
	});

	test("finds a stored article by the terms of its text", async () => {
		const { index } = await openIndex();

		index.putArticle(article("a", "Заголовок", "Ежеквартальный отчёт о выручке"));
		index.putArticle(article("b", "Другой", "Совсем про другое"));
		await index.commit();

		const postings = index.getManyPostings([["выручк"]]);
		const chunks = index.getManyChunks(postings[0][0].map((posting) => posting.id));
		expect(chunks.map((chunk) => chunk?.text)).toEqual(["Ежеквартальный отчёт о выручке"]);
	});

	test("putting an article again with the same metadata compares the blobs without failing", async () => {
		const { driver, index } = await openIndex();
		const same = article("a", "Заголовок", "Текст", { type: "diagram" });

		index.putArticle(same);
		await index.commit();
		index.putArticle(same);
		await index.commit();

		const stored = driver.prepare<[], { metadata: Buffer }>(
			"SELECT metadata FROM chunks WHERE metadata IS NOT NULL",
		);
		expect(stored.all()).toHaveLength(1);
		expect(Buffer.isBuffer(stored.get()?.metadata)).toBe(true);
	});

	test("a deleted article is not found, and compacting drops its words with their trigrams", async () => {
		const { driver, index } = await openIndex();
		index.putArticle(article("a", "Заголовок", "уникальноеслово"));
		await index.commit();
		const trigramsOf = () => driver.prepare<[], { n: number }>("SELECT count(*) AS n FROM trigrams").get()?.n;
		const before = trigramsOf();

		index.deleteArticle("a");
		await index.commit();
		expect(index.getPostings(["уникальноеслово"])[0]).toHaveLength(0);

		await index.compact();
		expect(before).toBeGreaterThan(0);
		expect(trigramsOf()).toBe(0);
	});

	test("a statement can run again after it failed", async () => {
		const driver = await openDriver();
		const insert = driver.prepare<[number, string]>("INSERT INTO articles([id], [key]) VALUES (?, ?)");

		insert.run(1, "a");
		expect(() => insert.run(1, "a")).toThrow();
		expect(Number(insert.run(2, "b").lastInsertRowid)).toBe(2);
	});

	test("a failed transaction leaves nothing behind", async () => {
		const driver = await openDriver();
		const insert = driver.prepare<[number, string]>("INSERT INTO articles([id], [key]) VALUES (?, ?)");

		const failing = driver.transaction(() => {
			insert.run(1, "a");
			throw new Error("stop");
		});

		expect(failing).toThrow("stop");
		expect(driver.inTransaction).toBe(false);
		expect(driver.prepare("SELECT 1 FROM articles").get()).toBeUndefined();
	});

	test("asking for WAL takes the journal a VFS without shared memory can have", async () => {
		const driver = await openDriver();

		expect(() => driver.pragma("journal_mode = WAL")).not.toThrow();
		expect(driver.prepare<[], { journal_mode: string }>("PRAGMA journal_mode").get()?.journal_mode).not.toBe("wal");
	});

	test("answers as the index in memory does", async () => {
		const tokenizer = createSearchTokenizer();
		const { index: sqlite } = await openIndex();
		const memory = await ArticleIndex.open(new MemoryFsProvider(), "index.kv", tokenizer);
		const articles = [
			article("a", "Первая статья", "Настройка каталога и шаблонов"),
			article("b", "Вторая статья", "Экспорт каталога в документ"),
		];

		for (const index of [sqlite, memory]) for (const a of articles) index.putArticle(a);
		await sqlite.commit();

		const textsOf = (index: typeof sqlite | typeof memory) => {
			const postings = index.getManyPostings([["каталог"]])[0][0];
			return (index.getManyChunks(postings.map((p) => p.id)) as { text: string }[]).map((c) => c.text).sort();
		};
		expect(textsOf(sqlite)).toEqual(textsOf(memory));
		expect(textsOf(sqlite)).toHaveLength(2);
	});
});

test("migrates old metadata and rolls back metadata and chunks together", async () => {
	const fs = new MemoryFsProvider();
	const legacy = await FsCommitableArticleStorageProvider.create({
		fsProvider: fs,
		storageFactory: (fsProvider) => FsCommitableSimpleArticleStorage.create({ fsProvider }),
	});
	const old = article("legacy", "Legacy title", "originaltoken");
	const articleWithPayload = (indexing: IndexingArticle, title: string) => ({
		...indexing,
		title,
		metadata: { catalogId: "example" },
		children: [],
	});
	await (await legacy.create(TENANT_NAME)).save([articleWithPayload(old, "Legacy title")]);
	await legacy.commit();
	const { index, driver } = await openIndex();
	index.putArticle(old);
	await index.commit();
	const payloads = new SqliteArticlePayloads(driver);
	const service = await createSearchService({
		fs,
		articleStorageFileProvider: { createRootPathIfNeed: async () => {} } as FileProvider,
		indexFactory: async () => ({
			reader: index,
			writer: index,
			payloads,
			commit: () => index.commit(),
			close: async () => index.close(),
			isEmpty: () => false,
		}),
	});

	expect(await fs.exists("info.json")).toBe(false);
	expect((await (await payloads.get()).getPayload(["legacy"]))[0].title).toBe("Legacy title");

	await service.searchService.updateAndWait({
		tenant: TENANT_NAME,
		articles: [articleWithPayload(article("legacy", "New title", "replacementtoken"), "New title")],
	});
	await service.rollbackUpdate();

	expect((await (await payloads.get()).getPayload(["legacy"]))[0].title).toBe("Legacy title");
	expect(index.getPostings(["originaltoken"])[0]).toHaveLength(1);
	expect(index.getPostings(["replacementtoken"])[0]).toHaveLength(0);
	index.close();
});

test("keeps the index and the old metadata when moving the metadata fails, and moves it on the next start", async () => {
	const fs = new MemoryFsProvider();
	const legacy = await FsCommitableArticleStorageProvider.create({
		fsProvider: fs,
		storageFactory: (fsProvider) => FsCommitableSimpleArticleStorage.create({ fsProvider }),
	});
	const old = article("legacy", "Legacy title", "originaltoken");
	await (await legacy.create(TENANT_NAME)).save([
		{ ...old, title: "Legacy title", metadata: { catalogId: "example" }, children: [] },
	]);
	await legacy.commit();
	const { index, driver } = await openIndex();
	index.putArticle(old);
	await index.commit();
	const refused = new SqliteArticlePayloads(driver);
	driver.exec(`CREATE TRIGGER refuse BEFORE INSERT ON search_payloads BEGIN SELECT RAISE(ABORT, 'disk full'); END`);
	const destroy = jest.fn();
	const open = (payloads: SqliteArticlePayloads) =>
		createSearchService({
			fs,
			articleStorageFileProvider: {
				createRootPathIfNeed: async () => {},
				delete: async () => {},
			} as unknown as FileProvider,
			indexFactory: async () => ({
				reader: index,
				writer: index,
				payloads,
				commit: () => index.commit(),
				close: async () => {},
				destroy,
				isEmpty: () => false,
			}),
		});

	const fallback = await open(refused);

	expect(destroy).not.toHaveBeenCalled();
	expect(await fs.exists("info.json")).toBe(true);
	expect(index.getPostings(["originaltoken"])[0]).toHaveLength(1);
	await fallback.searchService.updateAndWait({
		tenant: TENANT_NAME,
		articles: [
			{
				...article("fresh", "Fresh title", "freshtoken"),
				title: "Fresh title",
				metadata: { catalogId: "example" },
				children: [],
			},
		],
	});
	await fallback.commit();
	expect(index.getPostings(["freshtoken"])[0]).toHaveLength(1);

	driver.exec("DROP TRIGGER refuse");
	const payloads = new SqliteArticlePayloads(driver);
	await open(payloads);

	expect(await fs.exists("info.json")).toBe(false);
	expect((await (await payloads.get()).getPayload(["fresh"]))[0].title).toBe("Fresh title");
	index.close();
});
