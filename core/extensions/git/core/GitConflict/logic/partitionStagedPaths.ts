import type Path from "@core/FileProvider/Path/Path";
import { findMergeConflict } from "@ext/git/actions/MergeConflictHandler/logic/MergeConflictFinder";

export interface ConflictedFile {
	path: Path;
	repoPath: string;
	content: string;
	/** Properties both sides changed differently live in the manifest, not in the file's text. */
	hasDisputedProperties: boolean;
	deletionUndecided?: boolean;
}

export interface StagingPartition {
	stage: Path[];
	/** Still carries markers: staging it would resolve the conflict behind the reader's back. */
	hold: Path[];
	/** Repository-relative paths whose conflict is over and whose manifest entry can go. */
	resolved: string[];
}

const partitionStagedPaths = (paths: Path[], conflicted: ConflictedFile[]): StagingPartition => {
	const open = new Map(conflicted.map((file) => [file.path.value, file]));
	const partition: StagingPartition = { hold: [], resolved: [], stage: [] };

	for (const path of paths) {
		const file = open.get(path.value);
		if (!file) {
			partition.stage.push(path);
			continue;
		}
		if (findMergeConflict(file.content).length || file.hasDisputedProperties || file.deletionUndecided) {
			partition.hold.push(path);
			continue;
		}
		partition.stage.push(path);
		partition.resolved.push(file.repoPath);
	}

	return partition;
};

export default partitionStagedPaths;
