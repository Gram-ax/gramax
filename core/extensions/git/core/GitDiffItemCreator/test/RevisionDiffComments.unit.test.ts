import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import type ArticleParser from "@core/FileStructue/Article/ArticleParser";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import type FileStructure from "@core/FileStructue/FileStructure";
import { ItemType } from "@core/FileStructue/Item/ItemType";
import RevisionDiffItemCreator from "@ext/git/core/GitDiffItemCreator/RevisionDiffItemCreator";
import RevisionDiffPresenter from "@ext/git/core/GitDiffItemCreator/RevisionDiffPresenter";
import { isSelectableEntry } from "@ext/git/core/GitPublish/logic/isSelectableEntry";
import usePublishSelectedFiles from "@ext/git/core/GitPublish/usePublishSelectedFiles";
import type { ItemLink } from "@ext/navigation/NavigationLinks";
import { FileStatus } from "@ext/Watchers/model/FileStatus";
import { act, renderHook } from "@testing-library/react";

const createCommentsDiff = async (
	articlePath: string,
	{ articleExists = true, usesComments = true, status = FileStatus.modified } = {},
) => {
	const root = new Path("workspace/catalog");
	const commentsPath = articlePath.replace(/\.md$/, ".comments.yaml");
	const resourceManager = {
		resources: usesComments ? [new Path(commentsPath)] : [],
		getAbsolutePath: (path: Path) => root.join(path),
	};
	const article = {
		ref: { path: root.join(new Path(articlePath)), storageId: "1" },
		props: { order: 0 },
		getTitle: () => "Article",
		parsedContent: {
			read: async (read: (content: unknown) => unknown) =>
				read({
					parsedContext: {
						getResourceManager: () => resourceManager,
						getLinkManager: () => ({ resources: [] }),
					},
				}),
		},
	} as unknown as Article;
	const catalog = {
		basePath: root,
		customProviders: {},
		repo: {
			gvc: {
				diff: async () => ({
					mergeBase: "head",
					files: [
						{
							path: new Path(commentsPath),
							oldPath: new Path(commentsPath),
							status,
							added: 1,
							deleted: 1,
							isLfs: false,
							size: 50,
						},
					],
				}),
			},
		},
		getItemRefPath: (path: Path) => root.join(path),
		findItemByItemPath: (path: Path) =>
			articleExists && path.value === article.ref.path.value ? article : undefined,
		findItemByItemRef: () => (articleExists ? article : undefined),
		getPathname: async () => "/catalog/article",
		getRootCategoryRef: () => ({ path: root.join(new Path(".doc-root.yaml")), storageId: "1" }),
		getRepositoryRelativePath: () => new Path(".doc-root.yaml"),
		props: {},
	} as unknown as ReadonlyCatalog;
	const fs = {
		fp: {
			readdir: async () => (articleExists ? [new Path(articlePath).nameWithExtension] : []),
			getItemRef: (path: Path) => ({ path, storageId: "1" }),
		},
	} as unknown as FileStructure;
	const parser = { parse: async () => undefined } as unknown as ArticleParser;
	const creator = new RevisionDiffItemCreator(catalog, null, fs, parser, { type: "workdir" }, catalog, catalog);
	const diffItems = await creator.getDiffItems();
	const links: ItemLink[] = articleExists
		? [
				{
					type: ItemType.article,
					title: "Article",
					fileName: new Path(articlePath).nameWithExtension,
					ref: { path: root.join(new Path(articlePath)).value, storageId: "1" },
					pathname: "/catalog/article",
					icon: "",
					isCurrentLink: false,
				},
			]
		: [];
	const tree = new RevisionDiffPresenter({
		oldRoot: root.value,
		newRoot: root.value,
		oldItems: links,
		newItems: links,
		diffItems,
	}).present();

	return { diffItems, tree, commentsPath };
};

describe("Publishing comment-only changes", () => {
	test.each(["article.md", "section/article.md"])(
		"selects %s with its comments and no separate resource checkbox",
		async (articlePath) => {
			const { diffItems, tree, commentsPath } = await createCommentsDiff(articlePath);

			expect(diffItems.resources).toEqual([]);
			expect(diffItems.items).toHaveLength(1);
			expect(tree.data).toHaveLength(2);
			const [article, resource] = tree.data;
			expect(resource).toMatchObject({ type: "resource", parentPath: { path: articlePath } });
			expect(resource.indent).toBe(article.indent + 1);
			expect(isSelectableEntry(article)).toBe(true);
			expect(isSelectableEntry(resource)).toBe(false);

			const { result } = renderHook(() => usePublishSelectedFiles({ diffTree: tree }));
			act(() => result.current.selectAll(false));
			expect(result.current.selectedFiles.size).toBe(0);
			act(() => result.current.selectFile(articlePath, true));
			expect(result.current.selectedFiles).toEqual(new Set([articlePath, commentsPath]));
			act(() => result.current.selectFile(articlePath, false));
			expect(result.current.selectedFiles.size).toBe(0);
		},
	);

	test.each([{ articleExists: false }, { usesComments: false }, { status: FileStatus.delete }])(
		"keeps an unassigned comments file selectable: %j",
		async (options) => {
			const { diffItems, tree, commentsPath } = await createCommentsDiff("article.md", options);

			expect(diffItems.items).toEqual([]);
			expect(tree.data).toHaveLength(1);
			expect(tree.data[0]).toMatchObject({ type: "resource", parentPath: { path: null } });
			expect(isSelectableEntry(tree.data[0])).toBe(true);
			const { result } = renderHook(() => usePublishSelectedFiles({ diffTree: tree }));
			act(() => result.current.selectAll(false));
			act(() => result.current.selectFile(commentsPath, true));
			expect(result.current.selectedFiles).toEqual(new Set([commentsPath]));
		},
	);
});
