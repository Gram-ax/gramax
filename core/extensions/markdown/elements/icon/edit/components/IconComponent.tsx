import { BlockFrame } from "@ext/markdown/core/element/BlockFrame";
import InlineCommentView from "@ext/markdown/elements/comment/edit/components/View/InlineCommentView";
import Icon from "@ext/markdown/elements/icon/render/components/Icon";
import { type NodeViewProps, NodeViewWrapper } from "@tiptap/react";
import { memo, type ReactElement } from "react";

const IconMemoized = memo(
	({ code, svg, color, commentId }: { code: string; svg: string; color: string; commentId: string }) => {
		return (
			<InlineCommentView commentId={commentId}>
				<BlockFrame asChild>
					<span style={{ borderRadius: "var(--radius-small)" }}>
						<Icon {...{ code, svg, color }} />
					</span>
				</BlockFrame>
			</InlineCommentView>
		);
	},
);

const IconComponent = ({ node }: NodeViewProps): ReactElement => {
	const { code, svg, color } = node.attrs;
	const commentId = node.attrs.comment?.id;

	return (
		<NodeViewWrapper as={"span"}>
			<IconMemoized code={code} color={color} commentId={commentId} svg={svg} />
		</NodeViewWrapper>
	);
};

export default IconComponent;
