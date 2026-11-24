import type PrivateParserContext from "@ext/markdown/core/Parser/ParserContext/PrivateParserContext";
import getStaticVideoSrc from "@ext/markdown/elements/video/logic/getStaticVideoSrc";
import getVideoCoverSrc from "@ext/markdown/elements/video/logic/getVideoCoverSrc";
import registerVideoResource, { registerVideoCover } from "@ext/markdown/elements/video/logic/registerVideoResource";
import type { ParseSpec } from "../../../../core/edit/logic/Prosemirror/from_markdown";
import getVideoAttrs from "../../logic/getVideoAttrs";

const videoToken = (context?: PrivateParserContext): ParseSpec => ({
	node: "video",
	getAttrs: (tok) => {
		const attrs = getVideoAttrs(tok.attrs);
		registerVideoResource(context, attrs.path);
		registerVideoCover(context, attrs.cover);
		return {
			...attrs,
			staticSrc: getStaticVideoSrc(context, attrs.path),
			coverSrc: getVideoCoverSrc(context, attrs.cover),
		};
	},
});

export default videoToken;
