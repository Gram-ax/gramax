import Path from "@core/FileProvider/Path/Path";
import { agentConfig } from "../../core/agentConfig";
import { LinkAdapter } from "../parser/adapters/linkAdapter";
import { fail, ok, type ToolExecutionContext, type ToolExecutionResult } from "../tool";
import { CatalogItemLookup } from "../utils/catalogPaths";

type GetFilesNavigationInput = {
	catalogName: string;
	dirPath?: string;
};

type RepoNavigationNode = {
	path: string;
	type: "file" | "dir" | "symbolic";
	itemPath?: string;
	originalFilename?: string;
};

export async function runGetFilesNavigation({
	app,
	ctx,
	input,
	sessionId,
}: ToolExecutionContext): Promise<ToolExecutionResult> {
	const { catalogName, dirPath } = input as GetFilesNavigationInput;

	try {
		const catalog = await app.wm.current().getCatalog(catalogName, ctx);
		const wmFp = app.wm.current().getFileProvider();
		const normalizedDirPath = CatalogItemLookup.normalizePath(dirPath ?? "");
		const targetPath = normalizedDirPath ? catalog.basePath.join(new Path(normalizedDirPath)) : catalog.basePath;
		const relativePath = catalog.basePath.subDirectory(targetPath)?.removeExtraSymbols.value;
		if (relativePath == null) {
			return fail("Path resolves outside catalog root");
		}
		if (agentConfig.repoExcludedPathPatterns.some((pattern) => pattern.test(relativePath))) {
			return fail("Path is excluded by repository access policy");
		}
		if (!(await wmFp.exists(targetPath))) {
			return fail("Directory not found");
		}
		if (!(await wmFp.isFolder(targetPath))) {
			return fail("Target path is not a directory");
		}
		const fileHandles = app.agentManager.sessions.fileHandles(sessionId);
		const items = (await wmFp.getItems(targetPath))
			.sort((a, b) => {
				if (a.type === b.type) return a.name.localeCompare(b.name);
				if (a.type === "dir") return -1;
				if (b.type === "dir") return 1;
				return a.name.localeCompare(b.name);
			})
			.filter(
				(item) =>
					!agentConfig.repoExcludedPathPatterns.some((pattern) =>
						pattern.test(catalog.getRepositoryRelativePath(item.path).value),
					),
			);
		const children = await Promise.all(
			items.map(async (item): Promise<RepoNavigationNode> => {
				const path = catalog.getRepositoryRelativePath(item.path).value;
				const isResource = item.type === "file" && LinkAdapter.isResourceFile(new Path(path));
				const resource = isResource ? await LinkAdapter.toFolderResource(catalog.deref, item.path) : null;
				if (!resource || !fileHandles) return { path, type: item.type };
				return { path, type: item.type, ...fileHandles.list(resource) };
			}),
		);

		const tree = {
			path: relativePath,
			type: "dir",
			children,
		};

		return ok({
			catalogName,
			root: {
				path: tree.path,
				type: tree.type,
			},
			tree,
		});
	} catch (e) {
		const msg = e instanceof Error ? e.message : String(e);
		return fail(`Failed to build repository navigation: ${msg}`);
	}
}
