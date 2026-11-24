import type FileInfo from "@core/FileProvider/model/FileInfo";
import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import filesUnder from "@core/FileProvider/utils/filesUnder";
import fileHash from "@core/Resource/fileHash";

export interface RememberedFile {
	path: string;
	size: number;
	hash: string;
}

export type CatalogListing = () => Promise<FileInfo[]>;

export const listCatalogOnce = (fp: FileProvider, catalogRoot: Path): CatalogListing => {
	let listing: Promise<FileInfo[]> | null = null;
	return () => {
		listing ??= filesUnder(fp, catalogRoot, (folder) => folder.name === ".git");
		return listing;
	};
};

/**
 * The file moved with its section or article since it was copied: the same bytes somewhere in the catalog.
 * Only files of the same size are read, the same name first; one that cannot be read is skipped.
 */
const findMovedFile = async (
	fp: FileProvider,
	listing: CatalogListing,
	file: RememberedFile,
): Promise<Buffer | null> => {
	const name = new Path(file.path).nameWithExtension;
	const candidates = (await listing())
		.filter((item) => item.size === file.size)
		.sort((a, b) => Number(b.name === name) - Number(a.name === name));

	for (const candidate of candidates) {
		const content = await fp.readAsBinary(candidate.path).catch((): null => null);
		if (content && (await fileHash(content)) === file.hash) return content;
	}
	return null;
};

export default findMovedFile;
