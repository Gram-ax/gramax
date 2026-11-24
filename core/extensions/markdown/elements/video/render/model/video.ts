import type PrivateParserContext from "@ext/markdown/core/Parser/ParserContext/PrivateParserContext";
import getVideoCoverSrc from "@ext/markdown/elements/video/logic/getVideoCoverSrc";
import registerVideoResource, { registerVideoCover } from "@ext/markdown/elements/video/logic/registerVideoResource";
import {
	type Node,
	type RenderableTreeNodes,
	type Schema,
	SchemaType,
	Tag,
} from "../../../../core/render/logic/Markdoc/index";
import getVideoAttrs from "../../logic/getVideoAttrs";

export const video = (context?: PrivateParserContext): Schema => ({
	render: "Video",
	attributes: {
		path: { type: String },
		title: { type: String },
		scale: { type: String },
		width: { type: String },
		height: { type: String },
		cover: { type: String },
	},
	type: SchemaType.block,
	transform: (node: Node): RenderableTreeNodes => {
		const attrs = getVideoAttrs(node.attributes);
		registerVideoResource(context, attrs.path);
		registerVideoCover(context, attrs.cover);
		return new Tag("Video", { ...attrs, staticSrc: null, coverSrc: getVideoCoverSrc(context, attrs.cover) });
	},
});
