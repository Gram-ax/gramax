import FetchService from "@core-ui/ApiServices/FetchService";
import ButtonStateService from "@core-ui/ContextServices/ButtonStateService/ButtonStateService";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import t from "@ext/localization/locale/translate";
import getCommentButtonReason from "@ext/markdown/elements/comment/edit/logic/getCommentButtonReason";
import { getEditorContext } from "@ext/markdown/elementsUtils/editorContext/EditorContext";
import type { Editor } from "@tiptap/core";
import { GlassToolbarIcon, GlassToolbarToggleButton } from "@ui-kit/GlassToolbar";
import { memo, useCallback, useEffect, useState } from "react";

const CommentMenuButton = memo(({ editor }: { editor: Editor }) => {
	const [isSelected, setIsSelected] = useState(() => !editor.state.selection.empty);
	const { isActive, disabled, marks } = ButtonStateService.useCurrentAction({ mark: "comment" });
	const apiUrlCreator = useApiUrlCreator();

	useEffect(() => {
		const onSelectionUpdate = ({ editor }: { editor: Editor }) => {
			setIsSelected(!editor.state.selection.empty);
		};

		editor.on("selectionUpdate", onSelectionUpdate);
		return () => {
			editor.off("selectionUpdate", onSelectionUpdate);
		};
	}, [editor]);

	const reason = getCommentButtonReason({ marks, refusedByState: disabled });
	// Foreign content: a comment would be written into the open article.
	const noWrite = !!getEditorContext(editor).noWrite;
	const isButtonDisabled = !isSelected || Boolean(reason) || noWrite;

	const onClickHandler = useCallback(async () => {
		const res = await FetchService.fetch(apiUrlCreator.getNewCommentId());
		if (!res.ok) return;
		const commentId = await res.text();
		const selection = editor.state.selection;
		if (!selection) return;

		editor.commands.toggleComment({ id: commentId }, { from: selection.from, to: selection.to });
	}, [editor, apiUrlCreator]);

	return (
		<GlassToolbarToggleButton
			active={isActive}
			aria-label={t("leave-comment")}
			data-testid="tb-comment"
			disabled={isButtonDisabled}
			onClick={onClickHandler}
			tooltipText={isSelected && t(reason ?? "leave-comment")}
		>
			<GlassToolbarIcon icon={"comment"} />
		</GlassToolbarToggleButton>
	);
});

export default CommentMenuButton;
