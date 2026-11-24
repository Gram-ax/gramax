import { FileStatus } from "../../Watchers/model/FileStatus";
import DiffMatchPatch from "./diffMatchLib";
import getChanges from "./logic/DiffConverter";
import type { DiffHunk } from "./model/DiffHunk";
import type { VersionControlDiff } from "./model/VersionControlDiff";

export const getDiff = (
	oldContent: string,
	newContent: string,
	{ words }: { words: boolean } = { words: true },
): { changes: DiffHunk[]; added: number; removed: number } => {
	oldContent = oldContent ? oldContent.replaceAll("\n", " \n") : "";
	newContent = newContent ? newContent.replaceAll("\n", " \n") : "";
	const diff = new DiffMatchPatch();
	const diffs: VersionControlDiff[] = [];
	let d: DiffMatchPatch.Diff[];

	if (words) {
		d = diff.diff_words(oldContent, newContent);
	} else {
		d = diff.diff_main(oldContent, newContent);
		diff.diff_cleanupSemantic(d);
	}

	let content = newContent;
	d.map((dif, idx) => {
		if (dif[0]) {
			const i = d
				.slice(0, idx)
				.map((e) => e[1])
				.join("").length;
			if (dif[0] === -1) {
				content = content.slice(0, i) + dif[1] + content.slice(i);
			}
			diffs.push({
				range: {
					startIdx: i,
					endIdx: i + dif[1].length - 1,
				},
				type: dif[0] === 1 ? FileStatus.new : FileStatus.delete,
			});
		}
	});
	const changes = diff ? getChanges(content, diffs) : [];
	let added = 0;
	let removed = 0;
	changes.forEach((change) => {
		if (change.type === FileStatus.new) added++;
		else if (change.type === FileStatus.delete) removed++;
	});
	return { changes, added, removed };
};
