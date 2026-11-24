import type FileProvider from "@core/FileProvider/model/FileProvider";
import type Path from "@core/FileProvider/Path/Path";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import { resolvePortalLfsSourceData } from "@core/GitLfs/logic/pullGitLfsObjects";
import { resolveGitTreeTarget } from "@core/GitLfs/logic/resolveLfsPullTarget";
import { lfsPointer } from "@ext/git/core/GitCommands/LibGit2IntermediateCommands";
import { addEvent, Level } from "@ext/loggers/opentelemetry";

/**
 * HOTFIX STOPGAP (release/2026.11): LFS handling that belongs to the resource layer lives in search here, as a fourth
 * copy next to GitLfsLazyResourceLoader, pullLfsResourceIfPointer and resolveLfsObjectFile. develop replaces it with
 * one attachment read path that resolves LFS for every reader; on merging the release into develop, keep that path.
 *
 * Indexing reads an attachment with no reader's request behind it, so the lazy LFS loader never pulls its object and
 * the parser gets the pointer. On a portal, for a catalog read from a git tree, the object is pulled first with the
 * portal's own token; a pull into a tree writes no file a reader may be reading. A failed pull leaves the file as is.
 */
export async function pullLfsObjectForParse(
	catalog: ReadonlyCatalog,
	fp: FileProvider,
	absolutePath: Path,
): Promise<void> {
	const tree = resolveGitTreeTarget(fp, absolutePath);
	const gvc = catalog.repo?.gvc;
	if (!tree || !gvc) return;
	const sourceData = await resolvePortalLfsSourceData(catalog);
	if (!sourceData) return;

	try {
		const pointer = await lfsPointer({ repoPath: tree.repo, scope: tree.scope ?? "HEAD", path: tree.path.value });
		if (pointer) await gvc.pullLfsObjects(sourceData, [tree.path], false, tree.scope);
	} catch (error) {
		addEvent("lfs-pull-failed", Level.Commands, {
			catalog: catalog.name,
			path: absolutePath.value,
			error: String(error),
		});
	}
}
