import { BlockFrame } from "@ext/markdown/core/element/BlockFrame";
import HtmlTagComponent from "@ext/markdown/elements/htmlTag/edit/component/HtmlTagComponent";
import { type NodeViewProps, NodeViewWrapper } from "@tiptap/react";

const InlineHtmlTagComponent = ({ node }: NodeViewProps) => {
	return (
		<BlockFrame asChild>
			<NodeViewWrapper as="span">
				<HtmlTagComponent tree={node.attrs.content} />
			</NodeViewWrapper>
		</BlockFrame>
	);
};

export default InlineHtmlTagComponent;
