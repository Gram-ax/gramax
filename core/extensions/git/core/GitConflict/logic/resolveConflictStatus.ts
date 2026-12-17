import type Path from "@core/FileProvider/Path/Path";
import { findMergeConflict } from "@ext/git/actions/MergeConflictHandler/logic/MergeConflictFinder";
import { hasDisputeOutsideText, isFileConflict } from "@ext/git/core/GitConflict/logic/isOpenConflict";
import type { ArticleConflictRecord, ConflictManifest } from "@ext/git/core/GitConflict/model/ArticleConflict";
import type { GitStatus } from "@ext/git/core/GitWatcher/model/GitStatus";
import type Repository from "@ext/git/core/Repository/Repository";
import { FileStatus } from "@ext/Watchers/model/FileStatus";

export const hasMarkers = async (repo: Repository, path: Path): Promise<boolean> => {
	try {
		return findMergeConflict((await repo.fileProvider.read(repo.path.join(path))).toString()).length > 0;
	} catch {
		return true;
	}
};

/**
 * A path a decided move touched other than the article itself: the old one, the place not taken, a file
 * that went with the folder. Git holds them unmerged until the operation is finished, but the question
 * was the article's, and it is answered.
 */
const isSettledByMove = (tracked: Record<string, ArticleConflictRecord>, path: string) =>
	Object.values(tracked).some(
		({ path: article, placement }) =>
			!!placement?.decided &&
			path !== article &&
			[placement, ...(placement.companions ?? [])].some(({ from, incoming, mine }) =>
				[from, incoming, mine].includes(path),
			),
	);

/**
 * Answered with what the repository already has: git still holds it unmerged, but nothing changed. Only a
 * stash replay may hide it — a merge still needs its commit, and this file is what publishing it carries.
 */
const matchesHead = async (repo: Repository, path: Path): Promise<boolean> => {
	try {
		const [onDisk, atHead] = await Promise.all([
			repo.fileProvider.read(repo.path.join(path)),
			repo.gvc.showLastCommitContent(path),
		]);
		return onDisk.toString() === atHead;
	} catch {
		return false;
	}
};

const resolveConflictStatus = async (
	repo: Repository,
	{ files: tracked, operations }: Pick<ConflictManifest, "files" | "operations">,
	change: GitStatus,
	stateConflicts?: ReadonlySet<string>,
): Promise<FileStatus> => {
	const record = tracked[change.path.value];
	if (change.status === FileStatus.conflict && isSettledByMove(tracked, change.path.value))
		return (await repo.fileProvider.exists(repo.path.join(change.path))) ? FileStatus.new : FileStatus.delete;
	if (!record?.deleteOnFinish && (isFileConflict(record) || stateConflicts?.has(change.path.value)))
		return FileStatus.conflict;
	if (!change.path.value.endsWith(".md")) return change.status;
	if (record && !record.deleteOnFinish && hasDisputeOutsideText(record)) return FileStatus.conflict;
	if (!record && change.status !== FileStatus.conflict) return change.status;
	if (await hasMarkers(repo, change.path)) return FileStatus.conflict;
	if (change.status !== FileStatus.conflict) return change.status;
	if (record && operations[record.operationId]?.kind === "merge") return FileStatus.modified;
	return (await matchesHead(repo, change.path)) ? FileStatus.current : FileStatus.modified;
};

export default resolveConflictStatus;
