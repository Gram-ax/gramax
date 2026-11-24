import type { DiffTree2TreeFile } from "@ext/git/core/GitCommands/model/GitCommandsModel";
import type { ArticleMoveRecord } from "@ext/git/core/GitConflict/model/ArticleConflict";
import { FileStatus } from "@ext/Watchers/model/FileStatus";

const collectIncomingMoves = (changes: DiffTree2TreeFile[], mine: Set<string>): ArticleMoveRecord[] =>
	changes
		.filter((change) => change.status === FileStatus.rename && mine.has(change.oldPath.value))
		.map((change) => ({ oldPath: change.oldPath.value, path: change.path.value }));

export default collectIncomingMoves;
