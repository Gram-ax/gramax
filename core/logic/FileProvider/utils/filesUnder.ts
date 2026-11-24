import type FileInfo from "@core/FileProvider/model/FileInfo";
import type FileProvider from "@core/FileProvider/model/FileProvider";
import type Path from "@core/FileProvider/Path/Path";

/** Every file below `dir`, folders `skip` names passed over; a folder that cannot be listed holds nothing. */
const filesUnder = async (
	fp: FileProvider,
	dir: Path,
	skip: (folder: FileInfo) => boolean = () => false,
): Promise<FileInfo[]> =>
	(
		await Promise.all(
			(
				await fp.getItems(dir).catch((): FileInfo[] => [])
			).map((item) => {
				if (item.type === "dir") return skip(item) ? [] : filesUnder(fp, item.path, skip);
				return item.type === "file" ? [item] : [];
			}),
		)
	).flat();

export default filesUnder;
