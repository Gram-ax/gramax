import Path from "@core/FileProvider/Path/Path";
import { ItemType } from "@core/FileStructue/Item/ItemType";
import remove from "./remove";

// The redirect is what this covers; what happens to the files is `removeFiles.int.test.ts`.
jest.mock("@core/Resource/itemFilesDeps", () => ({
	// biome-ignore lint/style/useNamingConvention: expected
	__esModule: true,
	default: (_app: unknown, _ctx: unknown, catalog: unknown) => ({ catalog }),
}));
jest.mock("@core/Resource/itemFiles", () => ({
	deleteItemWithFiles: async (deps: { catalog: { deleteItem: (ref: unknown) => void } }, path: unknown) => {
		deps.catalog.deleteItem({ path });
		return [];
	},
}));

type RemoveArgs = Parameters<typeof remove.do>[0];
type MockItem = { key: string; type: ItemType; parent?: MockItem };

const root: MockItem = { key: ".", type: ItemType.category };
const section: MockItem = { key: "section/_index.md", type: ItemType.category, parent: root };
const first: MockItem = { key: "section/first.md", type: ItemType.article, parent: section };
const second: MockItem = { key: "section/second.md", type: ItemType.article, parent: section };
const third: MockItem = { key: "section/third.md", type: ItemType.article, parent: section };
const positioning: MockItem = { key: "positioning/_index.md", type: ItemType.category, parent: root };
const writers: MockItem = {
	key: "positioning/technical-writers/_index.md",
	type: ItemType.category,
	parent: positioning,
};
const messaging: MockItem = {
	key: "positioning/technical-writers/messaging.md",
	type: ItemType.article,
	parent: writers,
};
const other: MockItem = { key: "other.md", type: ItemType.article, parent: root };

const items: Record<string, MockItem> = Object.fromEntries(
	[section, first, second, third, positioning, writers, messaging, other].map((item) => [item.key, item]),
);
const children = new Map<MockItem, MockItem[]>([
	[root, [section, positioning, other]],
	[section, [first, second, third]],
	[positioning, [writers]],
	[writers, [messaging]],
]);
const pathname = (item: MockItem) =>
	item === root ? "catalog" : `catalog/-/${item.key.replace(/(\/_index)?\.md$/, "")}`;

describe("item/remove redirect", () => {
	let deleteItem: jest.Mock;

	const runRemoveArgs = (args: RemoveArgs, readOnlyTopCategories = false) => {
		deleteItem = jest.fn();
		const catalog = {
			behavior: { readOnlyTopCategories },
			findItemByItemPath: (p: Path) => items[p.value],
			getCategoryItems: (category: MockItem) => children.get(category) ?? [],
			getRootCategory: () => root,
			getPathname: async (item: MockItem) => pathname(item),
			deleteItem,
		};
		Reflect.set(remove, "_app", {
			wm: {
				current: () => ({
					getCatalog: async () => catalog,
					getFileProvider: () => ({ getItemRef: (p: Path) => ({ path: p }) }),
				}),
			},
			parser: null,
			parserContextFactory: null,
		});

		return remove.do(args);
	};

	const runRemove = (path: string, currentArticlePath: string) =>
		runRemoveArgs({
			ctx: null as unknown as RemoveArgs["ctx"],
			catalogName: "catalog",
			paths: [new Path(path)],
			currentArticlePath: new Path(currentArticlePath),
		});

	const runRemoveMany = (paths: string[], currentArticlePath: string, readOnlyTopCategories = false) =>
		runRemoveArgs(
			{
				ctx: null as unknown as RemoveArgs["ctx"],
				catalogName: "catalog",
				paths: paths.map((path) => new Path(path)),
				currentArticlePath: new Path(currentArticlePath),
			},
			readOnlyTopCategories,
		);

	it("redirects to the sibling above when the open article is removed", async () => {
		expect(await runRemove("section/third.md", "section/third.md")).toEqual({
			redirectPath: "catalog/-/section/second",
			movedFiles: [],
		});
		expect(deleteItem).toHaveBeenCalled();
	});

	it("redirects to the sibling above from the middle of the list", async () => {
		expect(await runRemove("section/second.md", "section/second.md")).toEqual({
			redirectPath: "catalog/-/section/first",
			movedFiles: [],
		});
	});

	it("redirects to the parent when the removed open article is the first one", async () => {
		expect(await runRemove("section/first.md", "section/first.md")).toEqual({
			redirectPath: "catalog/-/section",
			movedFiles: [],
		});
	});

	it("keeps the open article when another article is removed", async () => {
		expect(await runRemove("section/second.md", "section/third.md")).toEqual({
			redirectPath: null,
			movedFiles: [],
		});
	});

	it("redirects away when the open article lies inside the removed section", async () => {
		expect(await runRemove("positioning/_index.md", "positioning/technical-writers/messaging.md")).toEqual({
			redirectPath: "catalog/-/section",
			movedFiles: [],
		});
		expect(deleteItem).toHaveBeenCalled();
	});

	it("redirects away when the open article is the removed section itself", async () => {
		expect(await runRemove("positioning/_index.md", "positioning/_index.md")).toEqual({
			redirectPath: "catalog/-/section",
			movedFiles: [],
		});
	});

	it("redirects away when a nested section inside the removed one is open", async () => {
		expect(await runRemove("positioning/_index.md", "positioning/technical-writers/_index.md")).toEqual({
			redirectPath: "catalog/-/section",
			movedFiles: [],
		});
	});

	it("redirects to the parent when the removed section holding the open article is the first one", async () => {
		expect(await runRemove("section/_index.md", "section/second.md")).toEqual({
			redirectPath: "catalog",
			movedFiles: [],
		});
	});

	it("keeps the open article when it lies outside the removed section", async () => {
		expect(await runRemove("positioning/_index.md", "other.md")).toEqual({ redirectPath: null, movedFiles: [] });
	});

	it("keeps the open article when an article outside its section is removed", async () => {
		expect(await runRemove("other.md", "positioning/technical-writers/messaging.md")).toEqual({
			redirectPath: null,
			movedFiles: [],
		});
	});

	it("deletes several selected items in one command", async () => {
		expect(await runRemoveMany(["section/first.md", "other.md"], "section/third.md")).toEqual({
			redirectPath: null,
			movedFiles: [],
		});
		expect(deleteItem).toHaveBeenCalledTimes(2);
	});

	it("redirects past a selected previous sibling", async () => {
		expect(await runRemoveMany(["section/second.md", "section/third.md"], "section/third.md")).toEqual({
			redirectPath: "catalog/-/section/first",
			movedFiles: [],
		});
	});

	it("deletes a selected section only once when its child is also submitted", async () => {
		await runRemoveMany(["positioning/_index.md", "positioning/technical-writers/messaging.md"], "other.md");

		expect(deleteItem).toHaveBeenCalledTimes(1);
	});

	it("validates every selected item before deleting any of them", async () => {
		await expect(
			runRemoveMany(["other.md", "positioning/_index.md"], "section/third.md", true),
		).rejects.toBeDefined();
		expect(deleteItem).not.toHaveBeenCalled();
	});
});
