import articleBody from "@core/FileStructue/articleBody";
import { findMergeConflict } from "@ext/git/actions/MergeConflictHandler/logic/MergeConflictFinder";
import type { GitConflictResolution } from "@ext/markdown/elements/gitConflict/edit/logic/gitConflictDocument";
import type { JSONContent } from "@tiptap/core";

export interface MaterializedMine {
	doc: JSONContent;
	source: "working-copy" | "snapshot";
}

const sideContent = (node: JSONContent, kind: "mine" | "incoming") =>
	node.content?.find((side) => side.attrs?.kind === kind)?.content ?? [];

const chosen = (node: JSONContent): JSONContent[] => {
	const mine = sideContent(node, "mine");
	const incoming = sideContent(node, "incoming");
	switch (node.attrs?.resolution as GitConflictResolution | null) {
		case "incoming":
			return incoming;
		case "mine-incoming":
			return [...mine, ...incoming];
		case "incoming-mine":
			return [...incoming, ...mine];
		default:
			return mine;
	}
};

const projectMine = (node: JSONContent): JSONContent[] => {
	if (node.type === "gitConflict") return chosen(node);
	if (!node.content) return [node];
	return [{ ...node, content: node.content.flatMap(projectMine) }];
};

const hasConflictNode = (node: JSONContent): boolean =>
	node.type === "gitConflict" || node.content?.some(hasConflictNode) === true;

const markersStandOnBlockBoundaries = (content: string): boolean => {
	const lines = content.split("\n");
	return lines.every((line, index) => {
		if (line.startsWith("<<<<<<<")) return index === 0 || lines[index - 1]!.trim() === "";
		if (line.startsWith(">>>>>>>")) return index === lines.length - 1 || lines[index + 1]!.trim() === "";
		return true;
	});
};

const materializeMine = async (
	workingCopy: string,
	snapshot: string | null,
	parse: (markdown: string) => Promise<JSONContent>,
): Promise<MaterializedMine | null> => {
	const tree = await parse(articleBody(workingCopy));
	if (hasConflictNode(tree) && markersStandOnBlockBoundaries(workingCopy)) {
		return { doc: { ...tree, content: (tree.content ?? []).flatMap(projectMine) }, source: "working-copy" };
	}
	if (!findMergeConflict(workingCopy).length) return { doc: tree, source: "working-copy" };
	if (snapshot === null) return null;
	return { doc: await parse(articleBody(snapshot)), source: "snapshot" };
};

export default materializeMine;
