import Path from "@core/FileProvider/Path/Path";
import type PrivateParserContext from "@ext/markdown/core/Parser/ParserContext/PrivateParserContext";

const resolveImages = (orientation: string) => (markup: Record<string, string>, context: PrivateParserContext) => {
	const images = [markup.imageFirst, markup.imageSecond].filter((image) => image);
	images.forEach((image) => context.getResourceManager().set(new Path(image)));
	return { postfix: orientation, images };
};

export default resolveImages;
