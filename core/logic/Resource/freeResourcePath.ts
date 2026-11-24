import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import ResourceTrash from "@core/Resource/ResourceTrash";
import fileNameUtils from "@core-ui/fileNameUtils";

/**
 * `wanted` under a name no file of `dir` has — nor a file of `dir` in the trash, which an undo puts back at its path.
 * `dir` is workspace-relative, `wanted` and the result are relative to it.
 *
 * The name is composed (NFC): a file from Finder or a browser comes decomposed on macOS, while git stages names composed
 * there and Linux, NTFS and a git tree compare them byte by byte — a decomposed link would miss the file. The names
 * of the folder are composed too, so a file stored decomposed still takes its name.
 */
const freeResourcePath = async (
	fp: FileProvider,
	dir: Path,
	wanted: Path,
	baseFileName: string,
	alsoTaken: string[] = [],
): Promise<Path> => {
	const items = await fp.getItems(dir);
	const trashed = await new ResourceTrash(fp).namesIn(dir);
	const names = [...items.map((i) => i.name), ...trashed, ...alsoTaken].map((name) => `./${name.normalize("NFC")}`);

	const newName = fileNameUtils.getNewName(names, baseFileName.normalize("NFC"), wanted.extension);
	return wanted.parentDirectoryPath.value === "."
		? new Path(newName)
		: new Path([wanted.parentDirectoryPath.value, newName]);
};

export default freeResourcePath;
