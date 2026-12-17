import type Path from "@core/FileProvider/Path/Path";
import { MarkdownExtension } from "@core/FileStructue/Item/ItemExtensions";
import type { DiffTree2TreeFile } from "@ext/git/core/GitCommands/model/GitCommandsModel";

export const isMarkdownDiffPath = (path: Path): boolean =>
	Boolean(path.allExtensions?.length && path.allExtensions[path.allExtensions.length - 1] === MarkdownExtension);

export const partitionDiffFiles = (
	files: DiffTree2TreeFile[],
): { items: DiffTree2TreeFile[]; resources: DiffTree2TreeFile[] } => {
	const items: DiffTree2TreeFile[] = [];
	const resources: DiffTree2TreeFile[] = [];

	for (const file of files) {
		if (isMarkdownDiffPath(file.path)) items.push(file);
		else resources.push(file);
	}

	return { items, resources };
};
