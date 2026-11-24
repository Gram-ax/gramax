import Path from "@core/FileProvider/Path/Path";
import type PrivateParserContext from "@ext/markdown/core/Parser/ParserContext/PrivateParserContext";
import isCatalogVideoPath, { isCatalogCoverPath } from "@ext/markdown/elements/video/logic/isCatalogVideoPath";

const registerVideoResource = (context: PrivateParserContext | undefined, path: string) => {
	if (context && isCatalogVideoPath(path)) context.getResourceManager().set(new Path(path));
};

export const registerVideoCover = (context: PrivateParserContext | undefined, cover: string | null) => {
	if (context && isCatalogCoverPath(cover)) context.getResourceManager().set(new Path(cover));
};

export default registerVideoResource;
