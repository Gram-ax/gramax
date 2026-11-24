export const gitConflictToken = {
	block: "gitConflict",
	getAttrs: (token) => ({ raw: token.meta.raw }),
};

const gitConflictSideToken = (block: "gitConflictMineSide" | "gitConflictBaseSide" | "gitConflictIncomingSide") => ({
	block,
	getAttrs: (token) => ({
		kind: token.meta.kind,
		label: token.meta.label,
		raw: token.meta.raw,
	}),
});

export const gitConflictMineSideToken = gitConflictSideToken("gitConflictMineSide");
export const gitConflictBaseSideToken = gitConflictSideToken("gitConflictBaseSide");
export const gitConflictIncomingSideToken = gitConflictSideToken("gitConflictIncomingSide");
