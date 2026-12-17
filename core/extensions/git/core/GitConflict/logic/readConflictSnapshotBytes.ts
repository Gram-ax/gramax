import { isNotFound } from "@core/FileProvider/DiskFileProvider/DFPIOError";
import type ReadOnlyFileProvider from "@core/FileProvider/model/ReadOnlyFileProvider";
import Path from "@core/FileProvider/Path/Path";
import { parseLfsPointer } from "@core/GitLfs/logic/isLikelyLfsPointer";
import type ConflictManifestProvider from "@ext/git/core/GitConflict/ConflictManifestProvider";
import type { FrozenConflictSide } from "@ext/git/core/GitConflict/model/ArticleConflict";

export type ReadConflictSnapshotBytesOptions = {
	side: FrozenConflictSide;
	manifest: Pick<ConflictManifestProvider, "readSnapshotAsBinary">;
	fp?: Pick<ReadOnlyFileProvider, "readAsBinary"> | null;
	repoPath?: Path | null;
};

export type ConflictSnapshotBytes = {
	bytes: Buffer;
	isLfsPointer: boolean;
	lfsMissing: boolean;
	raw: Buffer;
	size: number;
};

const readConflictSnapshotBytes = async ({
	side,
	manifest,
	fp,
	repoPath,
}: ReadConflictSnapshotBytesOptions): Promise<ConflictSnapshotBytes | null> => {
	const raw = await manifest.readSnapshotAsBinary(side);
	if (!raw) return null;
	const lfs = parseLfsPointer(raw);
	if (!lfs) return { bytes: raw, isLfsPointer: false, lfsMissing: false, raw, size: raw.length };

	const objectRel = `.git/lfs/objects/${lfs.oid.slice(0, 2)}/${lfs.oid.slice(2, 4)}/${lfs.oid}`;
	let objectBytes: Buffer | null = null;
	if (fp?.readAsBinary && repoPath) {
		try {
			const data = await fp.readAsBinary(repoPath.join(new Path(objectRel)));
			if (data?.length) objectBytes = data;
		} catch (error) {
			if (!isNotFound(error)) throw error;
		}
	}

	if (objectBytes) {
		return { bytes: objectBytes, isLfsPointer: true, lfsMissing: false, raw, size: objectBytes.length };
	}

	return { bytes: raw, isLfsPointer: true, lfsMissing: true, raw, size: lfs.size };
};

export default readConflictSnapshotBytes;
