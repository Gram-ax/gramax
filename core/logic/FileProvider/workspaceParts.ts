import Path from "@core/FileProvider/Path/Path";

// Outside every catalog, so a part a closed tab left behind is neither among a catalog's changes nor published.
export const WORKSPACE_PARTS = ".workspace/parts";

/** A new file name among the parts, for a write to land in before it is moved into place. */
export const newWorkspacePart = (): Path =>
	new Path(`${WORKSPACE_PARTS}/${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);
