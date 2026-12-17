import { BlockFrame } from "@ext/markdown/core/element/BlockFrame";
import EditMarkdown from "@ext/markdown/elements/md/edit/component/EditMarkdown";
import RenderBlock from "@ext/markdown/elements/md/render/RenderBlock";
import { type NodeViewProps, NodeViewWrapper } from "@tiptap/react";

const EditBlock = ({ node, selected }: NodeViewProps) => {
	return (
		<BlockFrame asChild>
			<NodeViewWrapper as={"div"} contentEditable={false}>
				<EditMarkdown visible={selected}>
					<RenderBlock node={node.toJSON()} />
				</EditMarkdown>
			</NodeViewWrapper>
		</BlockFrame>
	);
};

export default EditBlock;
