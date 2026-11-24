import Path from "@core/FileProvider/Path/Path";
import type NodeTransformerFunc from "@ext/markdown/core/edit/logic/Prosemirror/NodeTransformerFunc";
import type PrivateParserContext from "@ext/markdown/core/Parser/ParserContext/PrivateParserContext";

const dropStaticSrcOfMissingVideo =
	(context: PrivateParserContext): NodeTransformerFunc =>
	async (node) => {
		if (node?.type !== "video") return { isSet: false, value: node };
		const isMissing = async (src: string, file: string) =>
			!!src && !(await context.getResourceManager().exists(new Path(file)));
		const dropsVideo = await isMissing(node.attrs.staticSrc, node.attrs.path);
		const dropsCover = await isMissing(node.attrs.coverSrc, node.attrs.cover);
		if (!dropsVideo && !dropsCover) return { isSet: false, value: node };
		const attrs = {
			...node.attrs,
			...(dropsVideo && { staticSrc: null }),
			...(dropsCover && { coverSrc: null }),
		};
		return { isSet: true, value: { ...node, attrs } };
	};

export default dropStaticSrcOfMissingVideo;
