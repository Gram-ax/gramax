import { ItemType } from "@core/FileStructue/Item/ItemType";
import type { CategoryLink, ItemLink } from "@ext/navigation/NavigationLinks";
import type { DiffItem, DiffItemResourceCollection, DiffResource } from "@ext/VersionControl/model/Diff";
import { FileStatus } from "@ext/Watchers/model/FileStatus";
import RevisionDiffPresenter from "./RevisionDiffPresenter";

describe("RevisionDiffTreePresenter", () => {
	const createDiffItem = (path: string, status = FileStatus.new): DiffItem => ({
		type: "item",
		filePath: { path, oldPath: path },
		status,
		title: path.split("/").pop(),
		resources: [],
		isChanged: true,
		added: 1,
		deleted: 0,
		hunks: [],
		order: 0,
		isLfs: false,
		size: 0,
	});

	const createDiffResource = (path: string, status = FileStatus.new): DiffResource => ({
		type: "resource",
		filePath: { path, oldPath: path },
		status,
		title: path.split("/").pop(),
		isChanged: true,
		added: 1,
		deleted: 0,
		hunks: [],
		isLfs: false,
		size: 0,
	});

	const createItemLink = (path: string, title?: string, type = ItemType.article): ItemLink => ({
		type,
		title: title || path.split("/").pop(),
		fileName: path.split("/").pop(),
		ref: { path: `catalog/${path}`, storageId: "1" },
		pathname: `/articles/${path}`,
		icon: "",
		isCurrentLink: false,
	});

	const createCategoryLink = (path: string, title: string, items: ItemLink[]): CategoryLink => ({
		...createItemLink(path, title, ItemType.category),
		type: ItemType.category,
		items,
		isExpanded: false,
		existContent: true,
	});

	test("создает плоское дерево для одиночного файла", () => {
		const items = [createItemLink("test.md")];
		const diffItems: DiffItemResourceCollection = {
			items: [createDiffItem("test.md")],
			resources: [],
		};

		const presenter = new RevisionDiffPresenter({
			oldRoot: "catalog",
			newRoot: "catalog",
			oldItems: items,
			newItems: items,
			diffItems,
		});

		const result = presenter.present();

		expect(result.data).toHaveLength(1);
		expect(result.data[0]).toMatchObject({
			type: "item",
			name: "test.md",
			overview: { added: 1, removed: 0, status: FileStatus.new },
			filepath: {
				new: "test.md",
				old: "test.md",
			},
		});
	});

	test("gathers what a provider owns under a group of its own", () => {
		const items = [createItemLink("test.md")];
		const template = {
			...createDiffItem(".gramax/templates/bug.md"),
			provider: { id: "bug", type: "template" as const },
		};
		const diffItems: DiffItemResourceCollection = {
			items: [createDiffItem("test.md"), template],
			resources: [],
		};

		const presenter = new RevisionDiffPresenter({
			oldRoot: "catalog",
			newRoot: "catalog",
			oldItems: items,
			newItems: items,
			diffItems,
		});

		const result = presenter.present();
		const group = result.data.find((entry) => entry.type === "node");

		expect(group).toMatchObject({ indent: 0, provider: "template", hasChilds: true });
		expect(result.data.at(-1)).toMatchObject({ filepath: { new: ".gramax/templates/bug.md" }, indent: 1 });
	});

	// A deleted article is in the old navigation and not in the new one. The pass that has no link
	// for it must leave it to the pass that has one, or the tree shows it twice and the first of the
	// two carries no pathname to open.
	test("leaves a deleted article to the pass whose navigation still has it", () => {
		const gone = createItemLink("category/gone.md", "Gone");
		const category = createCategoryLink("category", "Category", [gone]);
		const diffItems: DiffItemResourceCollection = {
			items: [createDiffItem("category/gone.md", FileStatus.delete)],
			resources: [],
		};

		const presenter = new RevisionDiffPresenter({
			oldRoot: "catalog",
			newRoot: "catalog",
			oldItems: [category],
			newItems: [],
			diffItems,
		});

		const items = presenter.present().data.filter((entry) => entry.type === "item");

		expect(items).toHaveLength(1);
		expect(items[0]).toMatchObject({ name: "Gone", pathname: "/articles/category/gone.md" });
	});

	test("создает плоскую структуру для файлов в категориях", () => {
		const file = createItemLink("category/nested/file.md", "Nested File");
		const nested = createCategoryLink("category/nested", "Nested", [file]);
		const category = createCategoryLink("category", "Category", [nested]);
		const items = [category];

		const diffItems: DiffItemResourceCollection = {
			items: [createDiffItem("category/nested/file.md")],
			resources: [],
		};

		const presenter = new RevisionDiffPresenter({
			oldRoot: "catalog",
			newRoot: "catalog",
			oldItems: items,
			newItems: items,
			diffItems,
		});

		const result = presenter.present();

		expect(result.data).toHaveLength(2);
		expect(result.data[0]).toMatchObject({
			breadcrumbs: [
				{ link: "/articles/category", name: "Category", path: "catalog/category" },
				{ link: "/articles/category/nested", name: "Nested", path: "catalog/category/nested" },
			],
			hasChilds: true,
			indent: 0,
			logicpath: "",
			type: "node",
		});
	});

	test("группирует множественные изменения", () => {
		const files = [createItemLink("category/file1.md", "File 1"), createItemLink("category/file2.md", "File 2")];
		const category = createCategoryLink("category", "Category", files);
		const items = [category];

		const diffItems: DiffItemResourceCollection = {
			items: [createDiffItem("category/file1.md"), createDiffItem("category/file2.md")],
			resources: [],
		};

		const presenter = new RevisionDiffPresenter({
			oldRoot: "catalog",
			newRoot: "catalog",
			oldItems: items,
			newItems: items,
			diffItems,
		});

		const result = presenter.present();

		expect(result.data).toHaveLength(3);
		expect(result.data[0]).toMatchObject({
			breadcrumbs: [{ link: "/articles/category", name: "Category", path: "catalog/category" }],
			hasChilds: true,
			indent: 0,
			logicpath: "",
			type: "node",
		});
	});

	test("корректно обрабатывает ресурсы", () => {
		const article = createItemLink("article.md", "Article");
		const items = [article];

		const diffItems: DiffItemResourceCollection = {
			items: [createDiffItem("article.md")],
			resources: [createDiffResource("article.md/resource.png"), createDiffResource("article.md/data.json")],
		};

		const presenter = new RevisionDiffPresenter({
			oldRoot: "catalog",
			newRoot: "catalog",
			oldItems: items,
			newItems: items,
			diffItems,
		});

		const result = presenter.present();

		expect(result.data).toHaveLength(3);
		expect(result.data[0]).toMatchObject({
			type: "item",
			name: "Article",
			filepath: {
				new: "article.md",
				old: "article.md",
			},
		});
		expect(result.data[1]).toMatchObject({
			type: "resource",
			name: "resource.png",
			icon: "file-image",
			filepath: {
				new: "article.md/resource.png",
				old: "article.md/resource.png",
			},
		});
		expect(result.data[2]).toMatchObject({
			type: "resource",
			name: "data.json",
			icon: "settings",
			filepath: {
				new: "article.md/data.json",
				old: "article.md/data.json",
			},
		});
	});

	test("lists a settings row's files under it, each marked as published with the row", () => {
		const settings: DiffResource = {
			...createDiffResource(".doc-root.yaml", FileStatus.modified),
			title: "Catalog settings",
			serviceGroup: "catalog-settings",
			resources: [createDiffResource("logo.svg"), createDiffResource(".gitattributes", FileStatus.modified)],
		};
		const presenter = new RevisionDiffPresenter({
			oldRoot: "catalog",
			newRoot: "catalog",
			oldItems: [],
			newItems: [],
			diffItems: {
				items: [],
				resources: [settings, { ...createDiffResource(".gramax/mr/open.yaml"), serviceGroup: "merge-request" }],
			},
		});

		const result = presenter.present();

		expect(
			result.data.map((entry) =>
				entry.type === "resource"
					? {
							type: entry.type,
							name: entry.name,
							indent: entry.indent,
							icon: entry.icon,
							ownerPath: entry.ownerPath,
						}
					: entry,
			),
		).toEqual([
			{ type: "resource", name: "Catalog settings", indent: 0, icon: "folder-cog", ownerPath: undefined },
			{ type: "resource", name: "logo.svg", indent: 1, icon: "file-image", ownerPath: ".doc-root.yaml" },
			{ type: "resource", name: ".gitattributes", indent: 1, icon: "binary", ownerPath: ".doc-root.yaml" },
			{ type: "resource", name: "open.yaml", indent: 0, icon: "git-pull-request-arrow", ownerPath: undefined },
		]);
		expect(result.overview).toEqual({ added: 2, deleted: 0, modified: 2 });
	});

	test("правильно считает общую статистику изменений", () => {
		const items = [createItemLink("new.md"), createItemLink("modified.md"), createItemLink("deleted.md")];

		const diffItems: DiffItemResourceCollection = {
			items: [
				{ ...createDiffItem("new.md"), status: FileStatus.new },
				{ ...createDiffItem("modified.md"), status: FileStatus.modified },
				{ ...createDiffItem("deleted.md"), status: FileStatus.delete },
			],
			resources: [
				{ ...createDiffResource("res1.png"), status: FileStatus.new },
				{ ...createDiffResource("res2.png"), status: FileStatus.delete },
			],
		};

		const presenter = new RevisionDiffPresenter({
			oldRoot: "catalog",
			newRoot: "catalog",
			oldItems: items,
			newItems: items,
			diffItems,
		});

		const result = presenter.present();

		expect(result.overview).toEqual({
			added: 2,
			deleted: 2,
			modified: 1,
		});
	});

	test("считает переименованную статью измененной", () => {
		const items = [createItemLink("section/moved.md")];

		const diffItems: DiffItemResourceCollection = {
			items: [
				{
					...createDiffItem("section/moved.md"),
					filePath: { path: "section/moved.md", oldPath: "moved.md" },
					status: FileStatus.rename,
				},
			],
			resources: [{ ...createDiffResource("section/moved.png"), status: FileStatus.rename }],
		};

		const presenter = new RevisionDiffPresenter({
			oldRoot: "catalog",
			newRoot: "catalog",
			oldItems: items,
			newItems: items,
			diffItems,
		});

		expect(presenter.present().overview).toEqual({ added: 0, deleted: 0, modified: 2 });
	});

	test("показывает новую и перемещенную статьи при сравнении двух коммитов", () => {
		const newRoot = "catalog:commit-abc";
		const scoped = (link: ItemLink): ItemLink => ({
			...link,
			ref: { ...link.ref, path: `${newRoot}/${link.ref.path.slice("catalog/".length)}` },
		});
		const oldItems = [createItemLink("moved.md", "Moved")];
		const newItems = [scoped(createItemLink("new.md", "New")), scoped(createItemLink("section/moved.md", "Moved"))];

		const diffItems: DiffItemResourceCollection = {
			items: [
				createDiffItem("new.md"),
				{
					...createDiffItem("section/moved.md"),
					filePath: { path: "section/moved.md", oldPath: "moved.md" },
					status: FileStatus.rename,
				},
			],
			resources: [],
		};

		const presenter = new RevisionDiffPresenter({ oldRoot: "catalog", newRoot, oldItems, newItems, diffItems });
		const result = presenter.present();
		const items = result.data.filter((entry) => entry.type === "item");

		expect(items).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					name: "New",
					overview: expect.objectContaining({ status: FileStatus.new }),
					filepath: { new: "new.md", old: "new.md" },
				}),
				expect.objectContaining({
					name: "Moved",
					overview: expect.objectContaining({ status: FileStatus.rename }),
					filepath: { new: "section/moved.md", old: "moved.md" },
				}),
			]),
		);
		expect(result.overview).toEqual({ added: 1, deleted: 0, modified: 1 });
	});

	test("keeps an article deleted from a section under the section when the section page changed too", () => {
		const kept = createItemLink("A/y.md", "Y");
		const deleted = createItemLink("A/x.md", "X");
		const oldItems = [createCategoryLink("A/_index.md", "A", [deleted, kept])];
		const newItems = [createCategoryLink("A/_index.md", "A", [kept])];
		const diffItems: DiffItemResourceCollection = {
			items: [createDiffItem("A/_index.md", FileStatus.modified), createDiffItem("A/x.md", FileStatus.delete)],
			resources: [],
		};

		const result = new RevisionDiffPresenter({
			oldRoot: "catalog",
			newRoot: "catalog",
			oldItems,
			newItems,
			diffItems,
		})
			.present()
			.data.map((entry) =>
				entry.type === "node" ? `node ${entry.indent}` : `${entry.filepath.old} ${entry.indent}`,
			);

		expect(result).toEqual(["A/_index.md 0", "A/x.md 1"]);
	});

	test("обрабатывает переименование файлов", () => {
		const items = [createItemLink("new-name.md", "New Name")];

		const diffItems: DiffItemResourceCollection = {
			items: [
				{
					...createDiffItem("new-name.md"),
					filePath: {
						path: "new-name.md",
						oldPath: "old-name.md",
					},
					status: FileStatus.modified,
				},
			],
			resources: [],
		};

		const presenter = new RevisionDiffPresenter({
			oldRoot: "catalog",
			newRoot: "catalog",
			oldItems: items,
			newItems: items,
			diffItems,
		});

		const result = presenter.present();

		expect(result.data[0]).toMatchObject({
			type: "item",
			name: "New Name",
			filepath: {
				new: "new-name.md",
				old: "old-name.md",
			},
		});
	});
});
