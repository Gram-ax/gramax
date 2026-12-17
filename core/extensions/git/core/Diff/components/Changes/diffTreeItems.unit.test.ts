import type {
	DiffFlattenTreeAnyItem,
	DiffFlattenTreeItem,
	DiffFlattenTreeNode,
} from "@ext/git/core/GitDiffItemCreator/RevisionDiffPresenter";
import { FileStatus } from "@ext/Watchers/model/FileStatus";
import { buildDiffTreeItems, serviceRowsStartId } from "./diffTreeItems";

const node = (logicpath: string, indent: number, hasChilds = true): DiffFlattenTreeNode => ({
	type: "node",
	logicpath,
	indent,
	hasChilds,
	breadcrumbs: [{ name: logicpath, link: "", path: logicpath }],
});

const item = (path: string, indent: number): DiffFlattenTreeItem =>
	({
		type: "item",
		name: path,
		pathname: path,
		logicpath: path,
		filepath: { new: path, old: path },
		overview: { added: 1, removed: 2, isLfs: false, size: 3, status: FileStatus.modified },
		isChanged: true,
		resources: [],
		indent,
		hasChilds: false,
	}) as DiffFlattenTreeItem;

describe("buildDiffTreeItems", () => {
	it("builds nesting from indent values and indexes source entries by row id", () => {
		const group = node("docs", 0);
		const child = item("docs/child.md", 1);
		const sibling = item("readme.md", 0);

		const result = buildDiffTreeItems([group, child, sibling]);

		expect(result.items).toHaveLength(2);
		expect(result.items[0]).toMatchObject({
			id: "node:docs:0",
			title: "docs",
			variant: "group",
			children: [{ id: "docs/child.md", title: "docs/child.md" }],
		});
		expect(result.items[1]).toMatchObject({ id: "readme.md", title: "readme.md", entry: sibling });
		expect(result.entriesById.get("docs/child.md")).toBe(child);
	});

	it("omits empty structural nodes", () => {
		const result = buildDiffTreeItems([node("empty", 0, false) as DiffFlattenTreeAnyItem]);

		expect(result.items).toEqual([]);
		expect(result.entriesById.size).toBe(0);
	});

	it("decorates conflicted publish entries without replacing their Git status in the source tree", () => {
		const source = item("article.md", 0);

		const result = buildDiffTreeItems([source], new Set(["article.md"]));
		const decorated = result.items[0];

		expect(decorated.entry).not.toBe(source);
		expect(decorated.entry.type === "node" ? undefined : decorated.entry.overview.status).toBe(FileStatus.conflict);
		expect(decorated.accentColor).toBe("hsl(var(--status-warning))");
		expect(source.overview.status).toBe(FileStatus.modified);
	});
});

describe("serviceRowsStartId", () => {
	const settings = {
		type: "resource",
		name: "Catalog settings",
		filepath: { new: ".doc-root.yaml", old: ".doc-root.yaml" },
		overview: { added: 1, removed: 0, isLfs: false, size: 3, status: FileStatus.modified },
		isChanged: true,
		isService: true,
		resources: [],
		indent: 0,
		hasChilds: false,
	} as DiffFlattenTreeAnyItem;

	it("names the first service row when articles stand above it", () => {
		const { items } = buildDiffTreeItems([node("docs", 0), item("docs/a.md", 1), settings]);

		expect(serviceRowsStartId(items)).toBe(".doc-root.yaml");
	});

	it("names none when the service rows are the whole list, so no gap opens above them", () => {
		const { items } = buildDiffTreeItems([settings]);

		expect(serviceRowsStartId(items)).toBeUndefined();
	});
});
