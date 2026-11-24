import type Context from "@core/Context/Context";
import type FileProvider from "@core/FileProvider/model/FileProvider";
import type Path from "@core/FileProvider/Path/Path";
import type BaseCatalog from "@core/FileStructue/Catalog/BaseCatalog";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import { resolveGitLfsSourceData, toRepoRelativeLfsPath } from "@core/GitLfs/logic/pullGitLfsObjects";
import { resolveLfsPullTarget } from "@core/GitLfs/logic/resolveLfsPullTarget";
import type { LfsObjectFile } from "@ext/git/core/GitCommands/model/GitCommandsModel";
import type RepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";

interface ResolveLfsObjectFileArgs {
	fp: FileProvider;
	catalog: BaseCatalog | ReadonlyCatalog;
	absolutePath: Path;
	ctx: Context;
	rp: RepositoryProvider;
}

/** Pulls the object first when it is absent; `null` when the file is not an LFS pointer or there is nothing to pull with. */
export async function resolveLfsObjectFile({
	fp,
	catalog,
	absolutePath,
	ctx,
	rp,
}: ResolveLfsObjectFileArgs): Promise<LfsObjectFile | null> {
	const gvc = catalog.repo?.gvc;
	if (!gvc) return null;

	const sourceData = await resolveGitLfsSourceData({ catalog, ctx, rp });
	if (!sourceData) return null;

	const target = resolveLfsPullTarget(fp, absolutePath) ?? { path: toRepoRelativeLfsPath(catalog, absolutePath) };
	return gvc.lfsObjectFile(sourceData, target.path, target.scope);
}
