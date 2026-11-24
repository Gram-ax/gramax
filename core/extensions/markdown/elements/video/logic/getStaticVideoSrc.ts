import { getExecutingEnvironment } from "@app/resolveModule/env";
import Path from "@core/FileProvider/Path/Path";
import type PrivateParserContext from "@ext/markdown/core/Parser/ParserContext/PrivateParserContext";
import { getRenderSrc } from "@ext/markdown/elements/image/edit/model/imageToken";
import isCatalogVideoPath from "@ext/markdown/elements/video/logic/isCatalogVideoPath";
import { encodeUrlPath } from "@ext/versioning/encodeUrlPath";
import { getVersionPrefix } from "../../../../../../apps/cli/src/logic/initialDataUtils/getVersionPrefix";
import { isShippedFile } from "../../../../../../apps/cli/src/logic/initialDataUtils/shippedFiles";

export const getStaticFileSrc = (context: PrivateParserContext, path: string): string | null => {
	const env = getExecutingEnvironment();
	// The build renders a version's pages from its own directory, so the path already starts with it.
	if (env === "cli") return encodeUrlPath(getRenderSrc(context, path));
	if (env !== "static") return null;

	const treePath = context.getResourceManager().getAbsolutePath(new Path(path)).value;
	if (!isShippedFile(treePath)) return null;
	const encodedVersionDir = getVersionPrefix();
	return new Path(encodedVersionDir).join(new Path(encodeUrlPath(treePath))).value;
};

const getStaticVideoSrc = (context: PrivateParserContext | undefined, path: string): string | null =>
	context && isCatalogVideoPath(path) ? getStaticFileSrc(context, path) : null;

export default getStaticVideoSrc;
