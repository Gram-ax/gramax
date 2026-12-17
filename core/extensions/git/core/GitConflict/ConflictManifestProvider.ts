import { isNotFound } from "@core/FileProvider/DiskFileProvider/DFPIOError";
import DiskFileProvider from "@core/FileProvider/DiskFileProvider/DiskFileProvider";
import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import { diskPathOf } from "@core/FileProvider/ResourceReadSource";
import asyncUtils from "@core/utils/asyncUtils";
import type GitMergeResult from "@ext/git/actions/MergeConflictHandler/model/GitMergeResult";
import { isFileConflict, isPlacementOpen } from "@ext/git/core/GitConflict/logic/isOpenConflict";
import { openDisputes, type PropertyDispute } from "@ext/git/core/GitConflict/logic/mergeProperties";
import { getStateConflictFiles } from "@ext/git/core/GitConflict/logic/stateConflictFiles";
import type {
	ArticleConflictRecord,
	ArticleMoveRecord,
	ConflictManifest,
	ConflictManifestMutation,
	FrozenConflictSide,
	FrozenSnapshot,
	PendingConflictOperation,
} from "@ext/git/core/GitConflict/model/ArticleConflict";
import RepositoryStateProvider from "@ext/git/core/Repository/state/RepositoryState";
import resolveGitDirectory from "@ext/git/core/resolveGitDirectory";
import { addEvent, Level, traced } from "@ext/loggers/opentelemetry";

const MANIFEST_PATH = new Path("gramax/conflicts.json");
const MANIFEST_WRITE_PATH = new Path("gramax/conflicts.json.tmp");
const MANIFEST_BROKEN_PATH = new Path("gramax/conflicts.json.broken");
const BLOBS_PATH = new Path("gramax/blobs");

const deleteSnapshot = async (fp: FileProvider, snapshot: Path): Promise<number> => {
	try {
		await fp.delete(snapshot);
		return 1;
	} catch (error) {
		if (isNotFound(error)) return 0;
		throw error;
	}
};

const emptyManifest = (): ConflictManifest => ({ files: {}, moves: {}, operations: {}, version: 1 });

const sameValue = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

const isObject = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null && !Array.isArray(value);

const isSide = (value: unknown): value is FrozenConflictSide =>
	isObject(value) && typeof value.path === "string" && typeof value.oid === "string";

const isNullableSide = (value: unknown): value is FrozenConflictSide | null => value === null || isSide(value);

const isIncomingCommit = (value: unknown) =>
	isObject(value) &&
	typeof value.oid === "string" &&
	typeof value.authorName === "string" &&
	typeof value.authorEmail === "string" &&
	typeof value.timestamp === "number";

type StoredArticleConflictRecord = Omit<ArticleConflictRecord, "unresolvedCount" | "properties"> & {
	unresolvedCount?: number;
	properties?: PropertyDispute[];
};

const isConflict = (value: unknown): value is StoredArticleConflictRecord =>
	isObject(value) &&
	typeof value.path === "string" &&
	typeof value.operationId === "string" &&
	isNullableSide(value.base) &&
	isNullableSide(value.mineFallback) &&
	isNullableSide(value.incoming) &&
	isIncomingCommit(value.incomingCommit) &&
	(value.incomingChange == null || isIncomingCommit(value.incomingChange)) &&
	(value.properties === undefined || (Array.isArray(value.properties) && value.properties.every(isDispute))) &&
	(value.kind === undefined || value.kind === "article" || value.kind === "file") &&
	(value.deleteOnFinish === undefined || typeof value.deleteOnFinish === "boolean") &&
	(value.placement === undefined || isPlacement(value.placement)) &&
	(value.relocatedResources === undefined ||
		(Array.isArray(value.relocatedResources) && value.relocatedResources.every(isRelocatedResource))) &&
	(value.materializedResources === undefined ||
		(Array.isArray(value.materializedResources) &&
			value.materializedResources.every((item) => typeof item === "string"))) &&
	(value.unresolvedCount === undefined ||
		(Number.isInteger(value.unresolvedCount) && (value.unresolvedCount as number) >= 0));

const isDispute = (value: unknown): boolean => isObject(value) && typeof value.key === "string";

const isRelocatedResource = (value: unknown): boolean =>
	isObject(value) && typeof value.from === "string" && typeof value.to === "string";

const isPlacement = (value: unknown): boolean =>
	isObject(value) &&
	typeof value.from === "string" &&
	typeof value.mine === "string" &&
	typeof value.incoming === "string" &&
	typeof value.group === "string" &&
	(value.decided === undefined || value.decided === "mine" || value.decided === "incoming") &&
	(value.companions === undefined || Array.isArray(value.companions));

const isMove = (value: unknown): value is ArticleMoveRecord =>
	isObject(value) && typeof value.path === "string" && typeof value.oldPath === "string";

type StoredOperation = Omit<PendingConflictOperation, "stashOids"> & {
	stashOid?: string | null;
	stashOids?: string[];
};

const isOperation = (value: unknown): value is StoredOperation =>
	isObject(value) &&
	(value.kind === "merge" || value.kind === "stash") &&
	typeof value.incomingParentOid === "string" &&
	typeof value.oursBranch === "string" &&
	typeof value.theirsBranch === "string" &&
	typeof value.squash === "boolean" &&
	typeof value.deleteAfterMerge === "boolean" &&
	typeof value.isMergeRequest === "boolean" &&
	(value.branchNameBefore === null || typeof value.branchNameBefore === "string") &&
	(value.commitHeadBefore === undefined ||
		value.commitHeadBefore === null ||
		typeof value.commitHeadBefore === "string") &&
	(value.stashOid === undefined || value.stashOid === null || typeof value.stashOid === "string") &&
	(value.stashOids === undefined ||
		(Array.isArray(value.stashOids) && value.stashOids.every((oid) => typeof oid === "string")));

/** A manifest a newer build wrote. Moving it aside would hide that build's conflicts from it for good. */
export class UnreadableManifestVersion extends Error {}

const parseManifest = (value: unknown): ConflictManifest => {
	if (isObject(value) && typeof value.version === "number" && value.version !== 1) {
		throw new UnreadableManifestVersion(`conflict manifest version ${value.version} is not one this build reads`);
	}
	if (!isObject(value) || value.version !== 1 || !isObject(value.files) || !isObject(value.operations)) {
		throw new Error("Invalid conflict manifest");
	}
	if (!Object.values(value.files).every(isConflict) || !Object.values(value.operations).every(isOperation)) {
		throw new Error("Invalid conflict manifest");
	}
	const moves = value.moves ?? {};
	if (!isObject(moves) || !Object.values(moves).every(isMove)) throw new Error("Invalid conflict manifest");
	const files = Object.fromEntries(
		Object.entries(value.files).map(([path, record]) => {
			const conflict = record as StoredArticleConflictRecord;
			return [
				path,
				{
					...conflict,
					properties: conflict.properties ?? [],
					unresolvedCount: conflict.unresolvedCount ?? 1,
				},
			];
		}),
	);
	const operations = Object.fromEntries(
		Object.entries(value.operations as Record<string, StoredOperation>).map(([id, operation]) => {
			const { stashOid, ...rest } = operation;
			return [
				id,
				{
					...rest,
					commitHeadBefore: operation.commitHeadBefore ?? null,
					stashOids: operation.stashOids ?? (stashOid ? [stashOid] : []),
				},
			];
		}),
	);
	return { files, moves, operations, version: 1 } as ConflictManifest;
};

export default class ConflictManifestProvider {
	private _mutationQueue: Promise<void> = Promise.resolve();
	private _cache: ConflictManifest | null = null;
	private _unreadable = false;

	/**
	 * Whether the file on disk said something this build could not use.
	 *
	 * The reads above answer with an empty manifest so that calling the merge off stays possible, and
	 * an empty manifest looks exactly like a catalog with nothing to resolve — which is why publishing
	 * asks this instead of trusting the records.
	 */
	get unreadable(): boolean {
		return this._unreadable;
	}

	constructor(
		private readonly _repoPath: Path,
		private readonly _fp: FileProvider,
	) {}

	async openConflictPaths(): Promise<Set<string>> {
		return new Set(Object.keys((await this.openConflictRecords()).files));
	}

	/** The whole manifest, read the same way and for the same reason as `openConflictPaths`. */
	openConflictRecords(): Promise<ConflictManifest> {
		return this._read();
	}

	async read(): Promise<ConflictManifest> {
		await this._mutationQueue;
		return this._read();
	}

	apply(mutation: ConflictManifestMutation): Promise<void> {
		for (const { unresolvedCount } of mutation.counts ?? []) {
			if (!Number.isInteger(unresolvedCount) || unresolvedCount < 0) {
				return Promise.reject(new Error("Invalid unresolved conflict count"));
			}
		}
		return this._enqueue(() =>
			traced("conflict-manifest-apply", { level: Level.Important, omitResult: true }, () =>
				this._apply(mutation),
			),
		);
	}

	async saveConflict(record: ArticleConflictRecord): Promise<void> {
		await this.apply({ upsert: [record] });
	}

	async setUnresolvedCount(path: string, unresolvedCount: number): Promise<void> {
		await this.apply({ counts: [{ path, unresolvedCount }] });
	}

	async getUnresolvedConflictRecords(): Promise<ArticleConflictRecord[]> {
		const manifest = await this.read();
		return Object.values(manifest.files).filter((record) => !isFileConflict(record) && record.unresolvedCount > 0);
	}

	/** The stashes are added to what the operation already holds; everything else is replaced. */
	async saveOperation(operationId: string, operation: PendingConflictOperation): Promise<void> {
		await this._enqueue(async () => {
			const manifest = await this._mutable();
			const held = manifest.operations[operationId]?.stashOids ?? [];
			const stashOids = [...held, ...operation.stashOids.filter((oid) => !held.includes(oid))];
			manifest.operations[operationId] = { ...operation, stashOids };
			await this._write(manifest);
		});
	}

	async recordMoves(moves: ArticleMoveRecord[]): Promise<void> {
		await this._enqueue(async () => {
			const manifest = await this._mutable();
			const next = Object.fromEntries(moves.map((move) => [move.path, move]));
			if (sameValue(manifest.moves, next)) return;
			manifest.moves = next;
			await this._write(manifest);
		});
	}

	async forgetMoves(published?: string[]): Promise<void> {
		await this._enqueue(async () => {
			const manifest = await this._mutable();
			const forget = published ?? Object.keys(manifest.moves);
			const kept = Object.entries(manifest.moves).filter(([path]) => !forget.includes(path));
			if (kept.length === Object.keys(manifest.moves).length) return;

			manifest.moves = Object.fromEntries(kept);
			await this._write(manifest);
		});
	}

	/** Everything the catalog froze for a merge that is being called off: records, pending work, blobs. */
	async discardAll(): Promise<void> {
		await this._enqueue(async () => {
			await this._write(emptyManifest());
		});
		await this.sweepSnapshots();
	}

	async removeConflict(path: string): Promise<void> {
		await this.apply({ remove: [path] });
	}

	async removeOperation(operationId: string): Promise<void> {
		await this._enqueue(async () => {
			const manifest = await this._mutable();
			if (!(operationId in manifest.operations)) return;
			delete manifest.operations[operationId];
			await this._write(manifest);
		});
	}

	/**
	 * Frozen sides the manifest no longer names.
	 *
	 * The backend freezes all three sides of every conflict in the index, articles and binaries alike,
	 * and only article conflicts ever reach a record — so for the rest this is the only thing that ever
	 * deletes them. Run when an operation ends, never while one is still freezing.
	 */
	async sweepSnapshots(): Promise<number> {
		const { fp, path } = await this._metadataStorage();
		const directory = path.join(BLOBS_PATH);
		let names: string[];
		try {
			names = await fp.readdir(directory);
		} catch (error) {
			if (isNotFound(error)) return 0;
			throw error;
		}

		const manifest = await this._read();
		const referenced = await this._referencedSnapshotOids(manifest);
		if (!referenced) return 0;

		const swept = await asyncUtils.mapAsync(
			names.filter((name) => !name.startsWith(".") && !referenced.has(name)),
			(name) => deleteSnapshot(fp, directory.join(new Path(name))),
		);
		return swept.reduce((total, value) => total + value, 0);
	}

	async readSnapshotAsBinary(side: FrozenConflictSide): Promise<Buffer> {
		const { fp, path } = await this._metadataStorage();
		return fp.readAsBinary(path.join(BLOBS_PATH).join(new Path(side.oid)));
	}

	async readSnapshot(side: FrozenConflictSide): Promise<FrozenSnapshot> {
		const { fp, path } = await this._metadataStorage();
		try {
			return { content: await fp.read(path.join(BLOBS_PATH).join(new Path(side.oid))), kind: "available" };
		} catch (error) {
			if (isNotFound(error)) return { kind: "unavailable" };
			throw error;
		}
	}

	/** Written beside the manifest and moved onto it: a write cut in half must not be what a reader finds. */
	private async _write(manifest: ConflictManifest): Promise<void> {
		const { fp, path } = await this._metadataStorage();
		const temporary = path.join(MANIFEST_WRITE_PATH);
		await fp.write(temporary, JSON.stringify(manifest));
		await fp.move(temporary, path.join(MANIFEST_PATH));
		this._cache = manifest;
		this._unreadable = false;
	}

	private _enqueue(operation: () => Promise<void>): Promise<void> {
		const result = this._mutationQueue.then(operation);
		this._mutationQueue = result.catch(() => undefined);
		return result;
	}

	private async _apply({
		upsert = [],
		counts = [],
		deletions = [],
		properties: propertyUpdates = [],
		placements = [],
		relocatedResources = [],
		materializedResources = [],
		relocations = [],
		remove = [],
		resolved = [],
	}: ConflictManifestMutation): Promise<void> {
		if (
			upsert.length === 0 &&
			counts.length === 0 &&
			deletions.length === 0 &&
			propertyUpdates.length === 0 &&
			placements.length === 0 &&
			relocatedResources.length === 0 &&
			materializedResources.length === 0 &&
			relocations.length === 0 &&
			remove.length === 0 &&
			resolved.length === 0
		) {
			addEvent("done", Level.Important, { reads: 0, writes: 0, removed: 0, snapshotDeletes: 0 });
			return;
		}
		const manifest = await this._mutable();
		const snapshotCandidates = new Set<string>();
		let changed = false;
		let removed = 0;

		for (const record of upsert) {
			const existing = manifest.files[record.path];
			if (existing) this._collectSnapshotOids(existing, snapshotCandidates);
			// The base never moves, and the disputes are not the upserting caller's to know: the freeze
			// sees three blobs, and what the two sides made of the property block is the ingest's answer.
			manifest.files[record.path] =
				existing && !isFileConflict(existing)
					? {
							...record,
							base: existing.base,
							materializedResources: existing.materializedResources ?? record.materializedResources,
							placement: existing.placement ?? record.placement,
							properties: existing.properties,
							relocatedResources: existing.relocatedResources ?? record.relocatedResources,
						}
					: record;
			changed = true;
		}

		for (const { path, letGo } of deletions) {
			const conflict = manifest.files[path];
			if (!conflict || conflict.deleteOnFinish === letGo) continue;
			manifest.files[path] = { ...conflict, deleteOnFinish: letGo, unresolvedCount: 0 };
			changed = true;
		}

		for (const { path, unresolvedCount } of counts) {
			const conflict = manifest.files[path];
			if (!conflict || conflict.unresolvedCount === unresolvedCount) continue;
			manifest.files[path] = { ...conflict, unresolvedCount };
			changed = true;
		}

		for (const { path, properties } of propertyUpdates) {
			const conflict = manifest.files[path];
			if (!conflict || sameValue(conflict.properties, properties)) continue;
			manifest.files[path] = { ...conflict, properties };
			changed = true;
		}

		for (const { path, decided } of placements) {
			const conflict = manifest.files[path];
			if (!conflict?.placement || conflict.placement.decided === decided) continue;
			manifest.files[path] = { ...conflict, placement: { ...conflict.placement, decided } };
			changed = true;
		}

		for (const { path, resources } of relocatedResources) {
			const conflict = manifest.files[path];
			if (!conflict || !resources.length) continue;
			const merged = [...(conflict.relocatedResources ?? [])];
			for (const entry of resources) {
				if (!merged.some((existing) => existing.from === entry.from && existing.to === entry.to)) {
					merged.push(entry);
				}
			}
			if (sameValue(conflict.relocatedResources ?? [], merged)) continue;
			manifest.files[path] = { ...conflict, relocatedResources: merged };
			changed = true;
		}

		for (const { path, resources } of materializedResources) {
			const conflict = manifest.files[path];
			if (!conflict || !resources.length) continue;
			const merged = [...(conflict.materializedResources ?? [])];
			for (const entry of resources) {
				if (!merged.includes(entry)) merged.push(entry);
			}
			if (sameValue(conflict.materializedResources ?? [], merged)) continue;
			manifest.files[path] = { ...conflict, materializedResources: merged };
			changed = true;
		}

		for (const { from, to } of relocations) {
			const conflict = manifest.files[from];
			if (!conflict || from === to) continue;
			delete manifest.files[from];
			manifest.files[to] = { ...conflict, path: to };
			changed = true;
		}

		// A settled path keeps its record with nothing left to resolve: the reader can undo, and the
		// count follows the document back up. The record itself goes when the operation is published.
		for (const path of resolved) {
			const conflict = manifest.files[path];
			if (
				!conflict ||
				isFileConflict(conflict) ||
				openDisputes(conflict.properties).length ||
				isPlacementOpen(conflict) ||
				conflict.unresolvedCount === 0
			)
				continue;
			manifest.files[path] = { ...conflict, unresolvedCount: 0 };
			changed = true;
		}

		const forget = [...remove];

		for (const path of new Set(forget)) {
			const conflict = manifest.files[path];
			if (!conflict) continue;
			this._collectSnapshotOids(conflict, snapshotCandidates);
			delete manifest.files[path];
			changed = true;
			removed++;
		}

		if (!changed) {
			addEvent("done", Level.Important, { reads: 1, writes: 0, removed: 0, snapshotDeletes: 0 });
			return;
		}
		await this._write(manifest);
		const snapshotDeletes = await this._deleteUnreferencedSnapshots(manifest, snapshotCandidates);
		addEvent("done", Level.Important, { reads: 1, writes: 1, removed, snapshotDeletes });
	}

	private _collectSnapshotOids(
		record:
			| Pick<ArticleConflictRecord, "base" | "mineFallback" | "incoming">
			| Pick<GitMergeResult, "base" | "mineFallback" | "incoming">,
		target: Set<string>,
	): void {
		for (const side of [record.base, record.mineFallback, record.incoming]) {
			if (side) target.add(side.oid);
		}
	}

	private async _referencedSnapshotOids(manifest: ConflictManifest): Promise<Set<string> | null> {
		const state = await RepositoryStateProvider.readFromDisk(this._fp, this._repoPath);
		if (state.value === "unreadable") return null;
		const referenced = new Set<string>();
		for (const record of Object.values(manifest.files)) this._collectSnapshotOids(record, referenced);
		for (const file of getStateConflictFiles(state)) this._collectSnapshotOids(file, referenced);
		return referenced;
	}

	/**
	 * Mutators edit in place and may fail before the write: they must not touch the cached object.
	 *
	 * Read past the cache, too. Another window on the same catalog has its own provider and its own
	 * cache, and a mutation built on what this one last saw would write that window's resolutions away.
	 */
	private async _mutable(): Promise<ConflictManifest> {
		this._cache = null;
		const manifest = await this._read();
		return {
			files: { ...manifest.files },
			moves: { ...manifest.moves },
			operations: { ...manifest.operations },
			version: 1,
		};
	}

	private async _read(): Promise<ConflictManifest> {
		if (this._cache) return this._cache;
		const { fp, path: directory } = await this._metadataStorage();
		const path = directory.join(MANIFEST_PATH);
		let content: string;
		try {
			content = await fp.read(path, { expectedNotFound: true });
		} catch (error) {
			if (isNotFound(error)) return emptyManifest();
			throw error;
		}
		try {
			this._cache = parseManifest(JSON.parse(content));
			this._unreadable = false;
			return this._cache;
		} catch (error) {
			// Answered with an empty manifest rather than thrown over: the abort path reads this same
			// file, so a manifest nobody can parse would otherwise leave the catalog conflicted with no
			// way back. A shape this build cannot read is moved aside; a version it cannot read is not,
			// because the build that wrote it still needs it.
			if (!(error instanceof UnreadableManifestVersion))
				await fp.move(path, directory.join(MANIFEST_BROKEN_PATH));
			addEvent("conflict-manifest-unreadable", Level.Important, { error: String(error), path: path.value });
			this._unreadable = true;
			this._cache = emptyManifest();
			return this._cache;
		}
	}

	private async _deleteUnreferencedSnapshots(manifest: ConflictManifest, candidates: Set<string>): Promise<number> {
		if (candidates.size === 0) return 0;
		const { fp, path } = await this._metadataStorage();
		const referenced = await this._referencedSnapshotOids(manifest);
		if (!referenced) return 0;
		const unreferenced = [...candidates].filter((oid) => !referenced.has(oid));
		const directory = path.join(BLOBS_PATH);
		const deleted = await asyncUtils.mapAsync(unreferenced, (oid) =>
			deleteSnapshot(fp, directory.join(new Path(oid))),
		);
		return deleted.reduce((total, value) => total + value, 0);
	}

	private async _metadataStorage(): Promise<{ fp: FileProvider; path: Path }> {
		const repoPath = diskPathOf(this._fp, this._repoPath);
		if (!repoPath) return { fp: this._fp, path: this._repoPath.join(new Path(".git")) };
		let directory: Path;
		try {
			directory = await resolveGitDirectory(repoPath);
		} catch (error) {
			if (!isNotFound(error)) throw error;
			directory = new Path(repoPath).join(new Path(".git"));
		}
		if (directory.value === new Path(repoPath).join(new Path(".git")).value)
			return { fp: this._fp, path: this._repoPath.join(new Path(".git")) };
		return { fp: new DiskFileProvider(Path.empty), path: directory };
	}
}
