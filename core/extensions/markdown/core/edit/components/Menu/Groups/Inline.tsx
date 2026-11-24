import { useAgentChatVisibility } from "@ext/agent/components/hooks/useAgentChatVisibility";
import DiscussInChat from "@ext/agent/components/panel/DiscussInChat";
import TextPrettify from "@ext/ai/components/Buttons/TextPrettify";
import { useLegacyAiAvailable } from "@ext/ai/components/useLegacyAiAvailable";
import useSupportedElements from "@ext/markdown/core/edit/components/Menu/Groups/hooks/useSupportedElements";
import CodeMenuButton from "@ext/markdown/elements/code/edit/components/CodeMenuButton";
import CommentMenuButton from "@ext/markdown/elements/comment/edit/components/CommentMenuButton";
import { FileMenuButton } from "@ext/markdown/elements/file/edit/components/FileMenuButton";
import FragmentLinkMenuButton from "@ext/markdown/elements/fragment-link/edit/components/FragmentLinkMenuButton";
import LinkMenuButton from "@ext/markdown/elements/link/edit/components/LinkMenuButton";
import { isEmbeddedEditor } from "@ext/markdown/elementsUtils/editorContext/EditorContext";
import type { Editor } from "@tiptap/core";
import { GlassToolbarGroup, GlassToolbarSeparator } from "@ui-kit/GlassToolbar";

export interface InlineMenuGroupButtons {
	link?: boolean;
	file?: boolean;
	code?: boolean;
	comment?: boolean;
	prettify?: boolean;
	discuss?: boolean;
	fragmentLink?: boolean;
}

interface InlineMenuGroupProps {
	editor?: Editor;
	onClick?: () => void;
	buttons?: InlineMenuGroupButtons;
}

const ArticleInlineActions = ({ editor, buttons }: InlineMenuGroupProps) => {
	const isLegacyAiAvailable = useLegacyAiAvailable();
	const { showToggle: isAgentChatEnabled } = useAgentChatVisibility();
	const { isCommentSupported } = useSupportedElements();
	const hasDiscuss = isAgentChatEnabled && (buttons?.discuss ?? true);
	const hasComment = isCommentSupported && (buttons?.comment ?? true);
	const hasPrettify = isLegacyAiAvailable && (buttons?.prettify ?? true);
	if (!hasDiscuss && !hasComment && !hasPrettify) return null;
	return (
		<>
			<GlassToolbarSeparator variant="inline" />
			<GlassToolbarGroup>
				{hasDiscuss && <DiscussInChat editor={editor} />}
				{hasComment && <CommentMenuButton editor={editor} />}
				{hasPrettify && <TextPrettify editor={editor} />}
			</GlassToolbarGroup>
		</>
	);
};

const InlineMenuGroup = ({ editor, onClick, buttons }: InlineMenuGroupProps) => {
	const { link = true, file = true, code = true, fragmentLink = true } = buttons || {};
	const isEmbedded = isEmbeddedEditor(editor);
	const hasFragmentLink = fragmentLink && !isEmbedded;

	return (
		<>
			{(link || code || file || hasFragmentLink) && (
				<GlassToolbarGroup>
					{link && <LinkMenuButton editor={editor} onClick={onClick} />}
					{code && <CodeMenuButton editor={editor} isInline />}
					{file && <FileMenuButton editor={editor} onSave={onClick} />}
					{hasFragmentLink && <FragmentLinkMenuButton editor={editor} />}
				</GlassToolbarGroup>
			)}
			{!isEmbedded && <ArticleInlineActions buttons={buttons} editor={editor} />}
		</>
	);
};

export default InlineMenuGroup;
