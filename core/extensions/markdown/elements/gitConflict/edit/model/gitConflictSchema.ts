import ElementGroups from "@ext/markdown/core/element/ElementGroups";

export const GIT_CONFLICT_NODES = new Set([
	"gitConflict",
	"gitConflictMineSide",
	"gitConflictBaseSide",
	"gitConflictIncomingSide",
]);

export const gitConflictSchema = {
	group: ElementGroups.block,
	content: "gitConflictMineSide gitConflictBaseSide? gitConflictIncomingSide",
	defining: true,
	isolating: true,
	attrs: {
		raw: { default: "" },
		resolution: { default: null },
	},
};

/** One schema per side, so `kind` cannot disagree with the node type it was built from. */
export const gitConflictSideSchema = (kind: "mine" | "base" | "incoming") => ({
	content: `${ElementGroups.block}*`,
	attrs: {
		kind: { default: kind },
		label: { default: "" },
		raw: { default: "" },
		author: { default: null },
		date: { default: null },
	},
});
