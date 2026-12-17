import {
	countRowFiles,
	countSelectedBytes,
	countSelectedVisibleEntries,
	countVisibleEntries,
	countVisibleOverview,
	isDiffEntryVisible,
} from "@ext/git/core/Diff/logic/utils/visibleDiffEntries";
import type { DiffFlattenTreeAnyItem } from "@ext/git/core/GitDiffItemCreator/RevisionDiffPresenter";
import { FileStatus } from "@ext/Watchers/model/FileStatus";

const node = (indent: number, logicpath: string): DiffFlattenTreeAnyItem =>
	({ type: "node", indent, logicpath, hasChilds: true, breadcrumbs: [] }) as DiffFlattenTreeAnyItem;

const item = (indent: number, path: string, oldPath = path): DiffFlattenTreeAnyItem =>
	({ type: "item", indent, filepath: { new: path, old: oldPath } }) as DiffFlattenTreeAnyItem;

const resource = (indent: number, path: string, oldPath = path): DiffFlattenTreeAnyItem =>
	({ type: "resource", indent, filepath: { new: path, old: oldPath } }) as DiffFlattenTreeAnyItem;

const articleFile = (indent: number, path: string, article: string): DiffFlattenTreeAnyItem =>
	({
		type: "resource",
		indent,
		filepath: { new: path, old: path },
		parentPath: { path: article, oldPath: article },
	}) as DiffFlattenTreeAnyItem;

const selectAll = () => true;

describe("isDiffEntryVisible", () => {
	test.each([
		["в корне каталога", articleFile(1, "video.webm", "article.md")],
		["в разделе", articleFile(2, "docs/video.webm", "docs/article.md")],
	])("прячет файл статьи %s только в упрощённом режиме", (_, entry) => {
		expect(isDiffEntryVisible(entry, false)).toBe(false);
		expect(isDiffEntryVisible(entry, true)).toBe(true);
	});

	test("не трогает статьи и файлы вне статей", () => {
		expect(isDiffEntryVisible(item(2, "docs/article.md"), false)).toBe(true);
		expect(isDiffEntryVisible(resource(0, "docs/pic.png"), false)).toBe(true);
		expect(isDiffEntryVisible(node(0, "docs"), false)).toBe(true);
	});

	test("прячет файлы настроек под строкой «Настройки каталога» только в упрощённом режиме", () => {
		const settingsFile = { ...resource(1, "logo.svg"), ownerPath: ".doc-root.yaml" } as DiffFlattenTreeAnyItem;

		expect(isDiffEntryVisible(resource(0, ".doc-root.yaml"), false)).toBe(true);
		expect(isDiffEntryVisible(settingsFile, false)).toBe(false);
		expect(isDiffEntryVisible(settingsFile, true)).toBe(true);
	});

	test.each([
		["изменённый", articleFile(1, "docs/_index.comments.yaml", "docs/_index.md")],
		[
			"удалённый",
			{
				...articleFile(1, "", "docs/_index.md"),
				filepath: { new: "", old: "docs/_index.comments.yaml" },
			} as DiffFlattenTreeAnyItem,
		],
	])("прячет привязанный %s файл комментариев только в упрощённом режиме", (_, entry) => {
		expect(isDiffEntryVisible(entry, false)).toBe(false);
		expect(isDiffEntryVisible(entry, true)).toBe(true);
	});

	test.each([
		["изменённый", resource(0, "docs/_index.comments.yaml")],
		["удалённый", resource(0, "", "docs/_index.comments.yaml")],
	])("показывает непривязанный %s файл комментариев в обоих режимах", (_, entry) => {
		expect(isDiffEntryVisible(entry, false)).toBe(true);
		expect(isDiffEntryVisible(entry, true)).toBe(true);
	});
});

describe("countSelectedVisibleEntries", () => {
	test("два видео в статье из корня каталога: в упрощённом режиме одна строка, в расширенном три", () => {
		const changes = [
			item(0, "article.md"),
			articleFile(1, "first.webm", "article.md"),
			articleFile(1, "second.webm", "article.md"),
		];

		expect(countSelectedVisibleEntries(changes, false, selectAll)).toBe(1);
		expect(countSelectedVisibleEntries(changes, true, selectAll)).toBe(3);
	});

	test("файл вне статей считается в обоих режимах", () => {
		const changes = [item(1, "docs/article.md"), resource(0, "docs/orphan.png")];

		expect(countSelectedVisibleEntries(changes, false, selectAll)).toBe(2);
		expect(countSelectedVisibleEntries(changes, true, selectAll)).toBe(2);
	});

	test("переименование — одна строка, хотя путей два", () => {
		const changes = [item(1, "docs/new.md", "docs/old.md")];

		expect(countSelectedVisibleEntries(changes, false, selectAll)).toBe(1);
		expect(countSelectedVisibleEntries(changes, true, selectAll)).toBe(1);
	});

	test("папки не считаются, невыбранное не считается", () => {
		const changes = [node(0, "docs"), item(1, "docs/a.md"), item(1, "docs/b.md")];
		const isSelected = (entry: DiffFlattenTreeAnyItem) =>
			entry.type !== "node" && entry.filepath.new === "docs/a.md";

		expect(countSelectedVisibleEntries(changes, false, isSelected)).toBe(1);
		expect(countSelectedVisibleEntries(changes, true, isSelected)).toBe(1);
	});

	test("пустое дерево", () => {
		expect(countSelectedVisibleEntries(undefined, false, selectAll)).toBe(0);
		expect(countSelectedVisibleEntries([], true, selectAll)).toBe(0);
	});
});

describe("countVisibleEntries", () => {
	test("считает видимые строки без папок в простом и расширенном режимах", () => {
		const changes = [
			node(0, "docs"),
			item(1, "docs/article.md"),
			articleFile(2, "docs/pic.png", "docs/article.md"),
			articleFile(2, "docs/article.comments.yaml", "docs/article.md"),
			resource(0, ".doc-root.yaml"),
			{ ...resource(1, "logo.svg"), ownerPath: ".doc-root.yaml" } as DiffFlattenTreeAnyItem,
			resource(0, "docs/orphan.comments.yaml"),
		];

		expect(countVisibleEntries(changes, false)).toBe(3);
		expect(countVisibleEntries(changes, true)).toBe(6);
	});

	test("пустой список", () => {
		expect(countVisibleEntries(undefined, false)).toBe(0);
		expect(countVisibleEntries([], true)).toBe(0);
	});
});

describe("countVisibleOverview", () => {
	const withStatus = (entry: DiffFlattenTreeAnyItem, status: FileStatus, isChanged = true) =>
		({ ...entry, isChanged, overview: { status } }) as DiffFlattenTreeAnyItem;

	const changes = [
		node(0, "docs"),
		withStatus(item(1, "docs/article.md"), FileStatus.modified, false),
		withStatus(articleFile(2, "docs/resources/new.png", "docs/article.md"), FileStatus.new),
		withStatus(articleFile(2, "docs/resources/old.png", "docs/article.md"), FileStatus.delete),
		withStatus(item(1, "docs/new.md", "docs/old.md"), FileStatus.rename),
		withStatus(articleFile(2, "docs/_index.comments.yaml", "docs/_index.md"), FileStatus.modified),
	];

	test("в упрощённом режиме считает только видимые строки, перенос — изменение", () => {
		// an article with changed images is one row, though the article itself did not change
		expect(countVisibleOverview(changes, false)).toEqual({ added: 0, deleted: 0, modified: 2 });
	});

	test("в расширенном режиме считает изменённые файлы: без папок и без статьи, которая только держит ресурсы", () => {
		expect(countVisibleOverview(changes, true)).toEqual({ added: 1, deleted: 1, modified: 2 });
	});

	test("статья, у которой изменились только комментарии, — одно изменение в обоих режимах", () => {
		const commentsOnly = [
			withStatus(item(1, "docs/1.md"), FileStatus.modified, false),
			withStatus(articleFile(2, "docs/1.comments.yaml", "docs/1.md"), FileStatus.modified),
		];

		expect(countVisibleOverview(commentsOnly, false)).toEqual({ added: 0, deleted: 0, modified: 1 });
		expect(countVisibleOverview(commentsOnly, true)).toEqual({ added: 0, deleted: 0, modified: 1 });
	});

	test("картинка, на которую ссылаются две статьи, считается один раз", () => {
		const shared = [
			withStatus(item(1, "docs/a.md"), FileStatus.modified),
			withStatus(articleFile(2, "docs/resources/pic.png", "docs/a.md"), FileStatus.new),
			withStatus(item(1, "docs/b.md"), FileStatus.modified),
			withStatus(articleFile(2, "docs/resources/pic.png", "docs/b.md"), FileStatus.new),
		];

		expect(countVisibleOverview(shared, false)).toEqual({ added: 0, deleted: 0, modified: 2 });
		expect(countVisibleOverview(shared, true)).toEqual({ added: 1, deleted: 0, modified: 2 });
	});

	test("пустой список", () => {
		expect(countVisibleOverview(undefined, false)).toEqual({ added: 0, deleted: 0, modified: 0 });
	});
});

describe("countSelectedBytes", () => {
	const sized = (entry: DiffFlattenTreeAnyItem, size: number) =>
		({ ...entry, overview: { size } }) as DiffFlattenTreeAnyItem;

	test("видео статьи считается, хотя его строка свернута, а общий файл двух статей — один раз", () => {
		const changes = [
			node(0, "docs"),
			sized(item(1, "docs/a.md"), 10),
			sized(articleFile(2, "docs/video.webm", "docs/a.md"), 1000),
			sized(item(1, "docs/b.md"), 20),
			sized(articleFile(2, "docs/video.webm", "docs/b.md"), 1000),
		];

		expect(countSelectedBytes(changes, selectAll)).toBe(1030);
	});

	test("невыбранное не считается", () => {
		const changes = [sized(item(0, "a.md"), 10), sized(item(0, "b.md"), 20)];
		const isSelected = (entry: DiffFlattenTreeAnyItem) => entry.type !== "node" && entry.filepath.new === "b.md";

		expect(countSelectedBytes(changes, isSelected)).toBe(20);
		expect(countSelectedBytes(undefined, selectAll)).toBe(0);
	});
});

describe("countRowFiles", () => {
	const files = (count: number) => Array.from({ length: count }, (_, i) => ({ filePath: { path: `f${i}` } }));

	test("считает файл строки и файлы, которые публикуются с ней", () => {
		const settings = { ...resource(0, ".doc-root.yaml"), resources: files(4) } as DiffFlattenTreeAnyItem;
		const article = { ...item(0, "a.md"), isChanged: true, resources: files(2) } as DiffFlattenTreeAnyItem;

		expect(countRowFiles(settings)).toBe(5);
		expect(countRowFiles(article)).toBe(3);
		expect(countRowFiles(resource(0, "pic.png"))).toBe(1);
	});

	test("не считает статью, у которой поменялись только ее файлы", () => {
		const article = { ...item(0, "a.md"), isChanged: false, resources: files(2) } as DiffFlattenTreeAnyItem;

		expect(countRowFiles(article)).toBe(2);
		expect(countRowFiles(node(0, "docs"))).toBe(0);
	});
});
