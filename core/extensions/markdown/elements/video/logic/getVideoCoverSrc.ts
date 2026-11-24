import { getExecutingEnvironment } from "@app/resolveModule/env";
import type PrivateParserContext from "@ext/markdown/core/Parser/ParserContext/PrivateParserContext";
import { getRenderSrc } from "@ext/markdown/elements/image/edit/model/imageToken";
import { getStaticFileSrc } from "@ext/markdown/elements/video/logic/getStaticVideoSrc";
import { isCatalogCoverPath } from "@ext/markdown/elements/video/logic/isCatalogVideoPath";

const getVideoCoverSrc = (context: PrivateParserContext | undefined, cover: string | null): string | null => {
	if (!context || !isCatalogCoverPath(cover)) return null;
	const env = getExecutingEnvironment();
	if (env === "static" || env === "cli") return getStaticFileSrc(context, cover);
	return getRenderSrc(context, cover) ?? null;
};

export default getVideoCoverSrc;
