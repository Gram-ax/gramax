import Path from "@core/FileProvider/Path/Path";
import isOpenConflict from "@ext/git/core/GitConflict/logic/isOpenConflict";
import type { ArticleConflictRecord, PendingConflictOperation } from "@ext/git/core/GitConflict/model/ArticleConflict";
import GitStash from "@ext/git/core/model/GitStash";
import type Repository from "@ext/git/core/Repository/Repository";
import type SourceData from "@ext/storage/logic/SourceDataProvider/model/SourceData";

/** The article already stands where the reader decided; git is given every path the moves touched. */
const settlePlacement = async (repo: Repository, { placement }: ArticleConflictRecord): Promise<Path[]> => {
	if (!placement) return [];
	const moved = [placement, ...(placement.companions ?? [])]
		.flatMap(({ from, mine, incoming }) => [from, mine, incoming])
		.map((path) => new Path(path));
	await repo.gvc.add(moved, true);
	return moved;
};

/** Stages what the records decided and gives the paths it staged. */
const settleRecords = async (repo: Repository, records: ArticleConflictRecord[]): Promise<Path[]> => {
	const manifest = repo.conflictManifest;
	const staged: Path[] = [];

	const letGo = records.filter((file) => file.deleteOnFinish);
	for (const file of letGo) {
		const path = new Path(file.path);
		try {
			await repo.fileProvider.delete(repo.path.join(path));
		} catch {
			// Already gone is the outcome this asks for; the staging below is what has to happen either way.
		}
		await repo.gvc.add([path], true);
		staged.push(path);
	}
	if (letGo.length) await manifest.apply({ remove: letGo.map((file) => file.path) });

	const settled = records.filter((file) => !file.deleteOnFinish);
	for (const file of settled) {
		const materialized = (file.materializedResources ?? []).map((path) => new Path(path));
		if (file.placement) {
			staged.push(...(await settlePlacement(repo, file)));
			if (materialized.length) {
				await repo.gvc.add(materialized, true);
				staged.push(...materialized);
			}
		} else {
			const paths = [
				new Path(file.path),
				...(file.relocatedResources ?? []).flatMap(({ from, to }) => [new Path(from), new Path(to)]),
				...materialized,
			];
			await repo.gvc.add(paths, true);
			staged.push(...paths);
		}
	}
	if (settled.length) await manifest.apply({ remove: settled.map((file) => file.path) });
	return staged;
};

const finishOne = async (
	repo: Repository,
	data: SourceData | null,
	id: string,
	operation: PendingConflictOperation,
	records: ArticleConflictRecord[],
): Promise<Path[]> => {
	const manifest = repo.conflictManifest;

	const staged = await settleRecords(repo, records);

	if (operation.kind === "stash") {
		for (const oid of operation.stashOids) await repo.gvc.deleteStash(new GitStash(oid));
		await manifest.removeOperation(id);
		return staged;
	}

	const message = await repo.gvc.formatMergeMessage(data, {
		isMergeRequest: operation.isMergeRequest,
		squash: operation.squash,
		theirs: operation.theirsBranch,
	});
	// The incoming side by oid, not by branch: the branch can move while the conflicts are being
	// resolved, and the merge has to record the revision it actually merged.
	const parents = operation.squash ? [operation.oursBranch] : [operation.oursBranch, operation.incomingParentOid];
	await repo.gvc.commit(message, data, parents);
	await repo.storage?.push(data);
	if (operation.deleteAfterMerge) await repo.deleteBranch(operation.theirsBranch, data);
	await manifest.removeOperation(id);
	return [];
};

const finalizeConflictOperation = async (
	repo: Repository,
	data: SourceData | null,
	{ only }: { only?: PendingConflictOperation["kind"] } = {},
): Promise<boolean> => {
	const manifest = repo.conflictManifest;
	if (!manifest) return false;

	const { files, operations } = await manifest.read();
	const ids = Object.keys(operations);
	const open = Object.values(files).filter(isOpenConflict);
	if (open.length) return false;
	// Records outlive their operation: one that finished while this record was still open took its
	// stash and its id with it, and nothing else would ever take the settled record out again.
	const orphans = Object.values(files).filter((file) => !ids.includes(file.operationId));
	if (!ids.length && !orphans.length) return false;
	if (only && ids.some((id) => operations[id].kind !== only)) return false;
	// A merge ends in a commit, and the commit needs credentials this caller may not have. Leaving
	// before anything is destroyed: the article the reader let go must not disappear from a catalog
	// whose merge is still unfinished.
	if (!data && ids.some((id) => operations[id].kind === "merge")) return false;

	// Each operation with the records it froze. A second conflicting pull while the first is still
	// deferred writes an operation of its own, and finishing them as one would commit the older
	// revision for both and leave the other's stash behind.
	const staged: Path[] = [];
	for (const id of ids) {
		const records = Object.values(files).filter((file) => file.operationId === id);
		staged.push(...(await finishOne(repo, data, id, operations[id], records)));
	}
	staged.push(...(await settleRecords(repo, orphans)));
	repo.noteSettledByConflicts(staged);
	await manifest.sweepSnapshots();
	// The paths settled above were read as conflicts a moment ago; a cached status keeps saying so.
	repo.resetCachedStatus();

	return true;
};

export default finalizeConflictOperation;
