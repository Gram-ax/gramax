import t from "@ext/localization/locale/translate";
import { cellSelectionToQuoteText } from "@ext/markdown/elements/table/logic/tableQuoteText";
import getSelectedText from "@ext/markdown/elementsUtils/getSelectedText";
import type { Editor } from "@tiptap/core";
import { useEditorState } from "@tiptap/react";
import { GlassToolbarIcon, GlassToolbarToggleButton } from "@ui-kit/GlassToolbar";
import { CellSelection } from "prosemirror-tables";
import { useCallback } from "react";
import { useAgentOpenCatalogPaths } from "../hooks/useAgentOpenCatalogPaths";
import { setAgentChatIsOpen } from "../store/AgentChatIsOpenStore";
import { setQuote } from "../store/ChatStore";

interface DiscussInChatButtonProps {
	getText: () => string;
	disabled?: boolean;
}

export const DiscussInChatButton = ({ getText, disabled }: DiscussInChatButtonProps) => {
	const { openCatalogName, openItemPath } = useAgentOpenCatalogPaths();

	const onClick = useCallback(() => {
		const text = getText();
		if (!text) return;

		setQuote(
			openCatalogName && openItemPath ? { text, catalogName: openCatalogName, itemPath: openItemPath } : { text },
		);

		setAgentChatIsOpen(true);
	}, [getText, openCatalogName, openItemPath]);

	return (
		<GlassToolbarToggleButton disabled={disabled} onClick={onClick} tooltipText={t("editor.ai.discuss")}>
			<GlassToolbarIcon icon="wand-sparkles" />
		</GlassToolbarToggleButton>
	);
};

const DiscussInChat = ({ editor }: { editor: Editor }) => {
	const disabled = useEditorState({
		editor,
		selector: ({ editor }) => editor?.state.selection.empty ?? true,
	});

	const getText = useCallback(() => {
		const { selection } = editor.state;
		return selection instanceof CellSelection ? cellSelectionToQuoteText(selection) : getSelectedText(editor.state);
	}, [editor]);

	return <DiscussInChatButton disabled={disabled} getText={getText} />;
};

export default DiscussInChat;
