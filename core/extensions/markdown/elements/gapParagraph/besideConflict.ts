import { GIT_CONFLICT_NODES } from "@ext/markdown/elements/gitConflict/edit/model/gitConflictSchema";
import type { ResolvedPos } from "@tiptap/pm/model";

const besideConflict = (Pos: ResolvedPos): boolean => {
	for (let depth = Pos.depth; depth >= 0; depth--) {
		if (GIT_CONFLICT_NODES.has(Pos.node(depth).type.name)) return true;
	}
	return GIT_CONFLICT_NODES.has(Pos.nodeAfter?.type.name ?? "");
};

export default besideConflict;
