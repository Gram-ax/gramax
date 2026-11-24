import type FileProvider from "@core/FileProvider/model/FileProvider";
import type Path from "@core/FileProvider/Path/Path";
import { type LfsPointer, readLfsPointer } from "@core/GitLfs/logic/isLikelyLfsPointer";
import { resolveGitTreeTarget } from "@core/GitLfs/logic/resolveLfsPullTarget";
import { lfsPointer } from "@ext/git/core/GitCommands/LibGit2IntermediateCommands";

/** `pointer` — an LFS pointer: in a working copy its object is not pulled; `content` — the file holds the bytes. */
export type VideoFileState = ({ kind: "pointer" } & LfsPointer) | { kind: "content" } | { kind: "missing" };

/** Tells an LFS pointer from content without reading the content, and without the pull a read of a pointer starts. */
const readVideoFileState = async (fp: FileProvider, absolutePath: Path): Promise<VideoFileState> => {
	if (!(await fp.exists(absolutePath))) return { kind: "missing" };
	const tree = resolveGitTreeTarget(fp, absolutePath);
	const pointer = await (tree
		? lfsPointer({ repoPath: tree.repo, scope: tree.scope ?? "HEAD", path: tree.path.value })
		: readLfsPointer(fp, absolutePath));
	return pointer ? { kind: "pointer", ...pointer } : { kind: "content" };
};

export default readVideoFileState;
