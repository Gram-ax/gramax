import type { JSONContent } from "@tiptap/core";
import type { Node } from "prosemirror-model";

export type GitConflictResolution = "mine" | "incoming" | "mine-incoming" | "incoming-mine";

export interface GitConflictSideData {
	kind: "mine" | "base" | "incoming";
	label: string;
	raw: string;
	author: string | null;
	date: string | null;
	content: JSONContent[];
	absent?: boolean;
	source?: { commitOid: string; path: string } | null;
}

export interface GitConflictRegion {
	pos: { from: number; to: number };
	resolution: GitConflictResolution | null;
	mine: GitConflictSideData;
	incoming: GitConflictSideData;
	base: GitConflictSideData | null;
}

const GIT_MARKER_LABELS = new Set(["HEAD", "ours", "theirs", "Updated upstream", "Stashed changes"]);

export const getIncomingConflictAuthor = (side: Pick<GitConflictSideData, "author" | "label">, fallback: string) => {
	const labelName = side.label?.split(":")[0]?.trim() ?? "";
	return side.author || (labelName && !GIT_MARKER_LABELS.has(labelName) ? labelName : fallback);
};

const sideData = (node: Node): GitConflictSideData => ({
	kind: node.attrs.kind,
	label: node.attrs.label,
	raw: node.attrs.raw,
	author: node.attrs.author,
	date: node.attrs.date,
	content: node.content.toJSON(),
});

const sidesOf = (node: Node) => {
	const sides = Array.from({ length: node.childCount }, (_, index) => node.child(index));
	const mine = sides.find((side) => side.attrs.kind === "mine");
	const incoming = sides.find((side) => side.attrs.kind === "incoming");
	const base = sides.find((side) => side.attrs.kind === "base") ?? null;
	return mine && incoming ? { base, incoming, mine } : null;
};

export const getGitConflictRegions = (doc: Node): GitConflictRegion[] => {
	const regions: GitConflictRegion[] = [];
	doc.descendants((node, pos) => {
		if (node.type.name !== "gitConflict") return true;
		const sides = sidesOf(node);
		if (sides) {
			regions.push({
				pos: { from: pos, to: pos + node.nodeSize - 1 },
				resolution: node.attrs.resolution,
				base: sides.base && sideData(sides.base),
				mine: sideData(sides.mine),
				incoming: sideData(sides.incoming),
			});
		}
		return false;
	});
	return regions;
};

/** Which sides a resolution keeps, in the order it keeps them. The one place that answer lives. */
export const resolutionOrder = (resolution: GitConflictResolution): ("mine" | "incoming")[] => {
	switch (resolution) {
		case "mine":
			return ["mine"];
		case "incoming":
			return ["incoming"];
		case "mine-incoming":
			return ["mine", "incoming"];
		case "incoming-mine":
			return ["incoming", "mine"];
	}
};

export const resolvedGitConflictContent = (conflict: Node, resolution: GitConflictResolution): JSONContent[] => {
	const sides = sidesOf(conflict);
	if (!sides) return [];

	return resolutionOrder(resolution).flatMap((kind) => sides[kind].content.toJSON());
};
