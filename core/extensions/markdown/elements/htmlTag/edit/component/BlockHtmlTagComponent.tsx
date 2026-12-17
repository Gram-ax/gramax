import { BlockFrame } from "@ext/markdown/core/element/BlockFrame";
import HtmlTagComponent from "@ext/markdown/elements/htmlTag/edit/component/HtmlTagComponent";
import { type NodeViewProps, NodeViewWrapper } from "@tiptap/react";

const BlockHtmlTagComponent = ({ node }: NodeViewProps) => {
	return (
		<BlockFrame asChild>
			<NodeViewWrapper>
				<HtmlTagComponent tree={node.attrs.content} />
			</NodeViewWrapper>
		</BlockFrame>
	);
};

export default BlockHtmlTagComponent;
