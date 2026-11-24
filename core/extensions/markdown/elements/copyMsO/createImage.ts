import DiskFileProvider from "@core/FileProvider/DiskFileProvider/DiskFileProvider";
import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import freeResourcePath from "@core/Resource/freeResourcePath";
import getImageFromBlob from "@ext/markdown/elements/copyMsO/getImageFromBlob";

const createImage = async (
	article: Article,
	fp: FileProvider,
	articlePath: Path,
	resourcePath: Path,
	resourceName: string,
) => {
	const fullResourcePath = new Path([resourcePath.value, resourceName]);
	const isBlob = resourcePath.value.startsWith("blob:");
	const fs = new DiskFileProvider(resourcePath);
	const data = isBlob
		? await getImageFromBlob(resourcePath.value).then((arrayBuffer: Buffer) => arrayBuffer)
		: await fs.readAsBinary(new Path(resourceName));

	if (!data) return;
	const baseFileName = isBlob ? article.getFileName() : fullResourcePath.name;
	const wanted = new Path(`./${baseFileName}.${fullResourcePath.extension || "png"}`);
	const newName = await freeResourcePath(fp, articlePath.parentDirectoryPath, wanted, baseFileName);

	return { newName, data };
};

export default createImage;
