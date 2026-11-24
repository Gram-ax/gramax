import type Context from "@core/Context/Context";
import type FileProvider from "@core/FileProvider/model/FileProvider";
import type Path from "@core/FileProvider/Path/Path";
import type BaseCatalog from "@core/FileStructue/Catalog/BaseCatalog";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import { parseLfsPointer, readLfsPointer } from "@core/GitLfs/logic/isLikelyLfsPointer";
import { pullGitLfsObjects, toRepoRelativeLfsPath } from "@core/GitLfs/logic/pullGitLfsObjects";
import { resolveLfsPullTarget } from "@core/GitLfs/logic/resolveLfsPullTarget";
import type RepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";

interface PullLfsResourceIfPointerArgs {
	fp: FileProvider;
	catalog: BaseCatalog | ReadonlyCatalog;
	absolutePath: Path;
	ctx: Context;
	rp: RepositoryProvider;
}

/**
 * Downloads the LFS object for `absolutePath` if the file is an unfetched pointer. Meant for read
 * paths that bypass ResourceManager (and therefore the lazy LFS loader), e.g. `article/resource/getByPath`.
 * Scope-aware: for a versioned catalog served by a GitTreeFileProvider the pointer is pulled from the
 * commit tree, otherwise a plain repo-relative workdir pull.
 */
export async function pullLfsResourceIfPointer({
	fp,
	catalog,
	absolutePath,
	ctx,
	rp,
}: PullLfsResourceIfPointerArgs): Promise<void> {
	if (!catalog.repo) return;

	const target = resolveLfsPullTarget(fp, absolutePath);

	// A GitTreeFileProvider stats a pointer at its object's size, so the size cannot gate its read; an unfetched
	// pointer reads back from a tree as the pointer bytes anyway.
	const pointer = target
		? parseLfsPointer(await fp.readAsBinary(absolutePath).catch(() => null))
		: await readLfsPointer(fp, absolutePath).catch(() => null);
	if (!pointer) return;

	const pullTarget = target ?? { path: toRepoRelativeLfsPath(catalog, absolutePath) };
	await pullGitLfsObjects({ catalog, ctx, paths: [pullTarget.path], rp, scope: pullTarget.scope });
}
