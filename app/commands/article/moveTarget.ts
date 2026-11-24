import type Application from "@app/types/Application";
import IoError from "@core/FileProvider/DiskFileProvider/DFPIOError";
import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import { FS_EXCLUDE_FILENAMES } from "@core/FileStructue/backend/scanExcludes";
import type BaseCatalog from "@core/FileStructue/Catalog/BaseCatalog";
import isCatalogListed from "@core/FileStructue/Catalog/isCatalogListed";
import { MarkdownExtension } from "@core/FileStructue/Item/ItemExtensions";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import { LibGit2Error } from "@ext/git/core/GitCommands/errors/LibGit2Error";
import BrokenRepository from "@ext/git/core/Repository/BrokenRepository";
import t from "@ext/localization/locale/translate";
import cloneSubject from "@ext/storage/logic/cloneSubject";
import type { Workspace } from "@ext/workspace/Workspace";

const hasLocalArticles = async (fp: FileProvider, folder: Path): Promise<boolean> => {
	const items = await fp.getItems(folder);
	for (const item of items) {
		if (FS_EXCLUDE_FILENAMES.includes(item.name)) continue;
		if (item.isFile() && item.path.extension === MarkdownExtension) return true;
		if (item.isDirectory() && (await hasLocalArticles(fp, item.path))) return true;
	}
	return false;
};

export const isArticleMoveTargetReady = async (
	app: Application,
	workspace: Workspace,
	entry: BaseCatalog | undefined,
): Promise<boolean> => {
	if (!entry || entry.props.isCloning || !isCatalogListed(entry)) return false;
	if (workspace.goingCloneAt(entry.basePath)) return false;
	const subject = cloneSubject(workspace.path(), entry.name);
	if ((["clone", "recover"] as const).some((kind) => app.operations.find(kind, subject)?.status === "error"))
		return false;

	const fp = workspace.getFileProvider();
	try {
		if (!(await fp.isFolder(entry.basePath))) return false;
		const hasGit = await fp.exists(entry.basePath.join(new Path(".git")));
		const broken = entry.repo instanceof BrokenRepository;
		if (broken ? hasGit || !!entry.repo.storage : entry.repo.isBare) return false;
		if (entry.repo.storage) await entry.repo.gvc.getCurrentBranchName(false);
		if (!entry.props.docrootIsNoneExistent && (await fp.exists(entry.getRootCategoryRef().path))) return true;
		if (workspace.isRegisteredCatalog(entry) || entry.upgrade("catalog")) return true;
		if (await hasLocalArticles(fp, entry.basePath)) return true;
		if (!hasGit || !entry.repo.gvc) return false;
		if (!entry.repo.storage) await entry.repo.gvc.getCurrentBranchName(false);
		return true;
	} catch (error) {
		if (error instanceof DefaultError || error instanceof LibGit2Error || error instanceof IoError) return false;
		throw error;
	}
};

export const assertArticleMoveTargetReady = async (
	app: Application,
	workspace: Workspace,
	name: string,
): Promise<void> => {
	const entry = await workspace.getBaseCatalog(name);
	if (!(await isArticleMoveTargetReady(app, workspace, entry)))
		throw new DefaultError(t("article.move.target-not-ready", { name: entry?.props.title || name }));
};
