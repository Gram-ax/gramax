import type FileProvider from "@core/FileProvider/model/FileProvider";
import type Path from "@core/FileProvider/Path/Path";

const readIfFile = async (fp: FileProvider, path: Path): Promise<Buffer | null> =>
	(await fp.exists(path)) && !(await fp.isFolder(path)) ? fp.readAsBinary(path) : null;

export default readIfFile;
