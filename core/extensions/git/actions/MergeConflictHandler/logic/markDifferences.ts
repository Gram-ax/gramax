import { GitMarkers } from "@ext/git/actions/MergeConflictHandler/Monaco/logic/mergeConflictParser";
import { diffLines } from "diff";

type Hunk = { top: string; bottom: string };

const withNewline = (text: string) => (text.endsWith("\n") ? text : `${text}\n`);

const isBlank = (text: string) => !text.trim();

const markDifferences = (top: string, bottom: string, topLabel: string, bottomLabel: string): string => {
	const marked = (hunk: Hunk) =>
		`${GitMarkers.startHeader} ${topLabel}\n${hunk.top}${GitMarkers.splitter}\n${hunk.bottom}${GitMarkers.endFooter} ${bottomLabel}\n`;

	const changes = diffLines(withNewline(top), withNewline(bottom));
	let out = "";
	let hunk: Hunk | null = null;
	let pendingBlank = "";

	for (const change of changes) {
		if (change.added || change.removed) {
			hunk ??= { top: "", bottom: "" };
			hunk.top += pendingBlank;
			hunk.bottom += pendingBlank;
			pendingBlank = "";
			if (change.removed) hunk.top += change.value;
			else hunk.bottom += change.value;
			continue;
		}

		if (hunk && isBlank(change.value)) {
			pendingBlank += change.value;
			continue;
		}

		if (hunk) out += marked(hunk);
		out += pendingBlank + change.value;
		hunk = null;
		pendingBlank = "";
	}

	if (hunk) out += marked(hunk);
	return out + pendingBlank;
};

export default markDifferences;
