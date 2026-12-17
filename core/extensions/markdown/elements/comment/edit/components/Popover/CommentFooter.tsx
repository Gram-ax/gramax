import { cn } from "@core-ui/utils/cn";
import t from "@ext/localization/locale/translate";
import {
	type CommentInputProps,
	countCharacters,
} from "@ext/markdown/elements/comment/edit/components/Popover/CommentInput";
import type { Editor } from "@tiptap/react";
import { Button, IconButton } from "@ui-kit/Button";
import { Tooltip, TooltipContent, TooltipShortcut, TooltipTrigger } from "@ui-kit/Tooltip";
import { memo, type ReactElement, useEffect, useState } from "react";

interface CommentConfirmButtonProps extends Pick<CommentFooterProps, "onConfirm" | "editor" | "editable" | "sending"> {
	isNewComment?: boolean;
	disabled?: boolean;
}

interface CommentFooterProps extends Pick<CommentInputProps, "onConfirm" | "onCancel" | "maxLength"> {
	isNewComment?: boolean;
	sending?: boolean;
	editable?: boolean;
	editor: Editor;
}

const CONFIRM_SHORTCUT = "Mod-Enter";
const CANCEL_SHORTCUT = "Esc";

const WithTooltip = ({ text, hotKey, children }: { text: string; hotKey: string; children: ReactElement }) => (
	<Tooltip>
		<TooltipContent>
			<div className="flex items-center gap-2">
				{text}
				<TooltipShortcut className="p-0" value={hotKey} />
			</div>
		</TooltipContent>
		<TooltipTrigger asChild>{children}</TooltipTrigger>
	</Tooltip>
);

const CommentConfirmButton = ({ isNewComment, editor, onConfirm, disabled, sending }: CommentConfirmButtonProps) => {
	if (!isNewComment) {
		return (
			<WithTooltip hotKey={CONFIRM_SHORTCUT} text={t("save")}>
				<Button
					disabled={disabled || sending}
					onClick={() => onConfirm(editor.getJSON().content)}
					size="xs"
					variant="primary"
				>
					{t("save")}
				</Button>
			</WithTooltip>
		);
	}

	return (
		<WithTooltip hotKey={CONFIRM_SHORTCUT} text={t("send")}>
			<IconButton
				aria-label={t("send")}
				className="h-auto rounded-lg"
				disabled={disabled || sending}
				icon={sending ? "loader-circle" : "arrow-up"}
				iconClassName={cn("h-4 w-4", sending && "animate-spin")}
				onClick={() => onConfirm(editor.getJSON().content)}
				size="xs"
			/>
		</WithTooltip>
	);
};

const CommentCancelButton = ({ onCancel, isNewComment }: { onCancel: () => void; isNewComment: boolean }) => {
	if (!isNewComment) {
		return (
			<WithTooltip hotKey={CANCEL_SHORTCUT} text={t("cancel")}>
				<Button onClick={onCancel} size="xs" variant="outline">
					{t("cancel")}
				</Button>
			</WithTooltip>
		);
	}

	return (
		<WithTooltip hotKey={CANCEL_SHORTCUT} text={t("cancel")}>
			<IconButton aria-label={t("cancel")} icon="x" onClick={onCancel} size="xs" variant="text" />
		</WithTooltip>
	);
};

const useCharacterCount = (editor: Editor) => {
	const [count, setCount] = useState(() => (editor && !editor.isDestroyed ? countCharacters(editor.state.doc) : 0));
	const [empty, setEmpty] = useState(() => !editor || editor.isDestroyed || editor.isEmpty);

	useEffect(() => {
		if (!editor || editor.isDestroyed) return;

		const onUpdate = ({ editor }: { editor: Editor }) => {
			setEmpty(editor.isEmpty);
			setCount(countCharacters(editor.state.doc));
		};

		onUpdate({ editor });
		editor.on("update", onUpdate);
		return () => {
			editor.off("update", onUpdate);
		};
	}, [editor]);

	return { count, empty };
};

const isNearLimit = (count: number, maxLength: number) => count > maxLength * 0.9;

const CharacterCounter = ({ count, maxLength }: { count: number; maxLength: number }) => (
	<span
		className={cn("whitespace-nowrap text-xs", count > maxLength ? "text-status-error" : "text-muted")}
		data-testid="comment-character-count"
	>
		{count} / {maxLength}
	</span>
);

export const CommentFooter = memo((props: CommentFooterProps) => {
	const { onConfirm, onCancel, editor, isNewComment = true, editable, maxLength, sending } = props;
	const { count, empty } = useCharacterCount(editor);
	const disabled = empty || (!!maxLength && count > maxLength);

	const isOldNotEditableComment = !isNewComment && !editable;

	return (
		<div
			className={cn(
				"flex items-center gap-1.5 ml-auto transition-[height,opacity]",
				!isNewComment && "w-full justify-end",
				!isNewComment && editable && "mt-3",
				isOldNotEditableComment && "overflow-hidden",
			)}
			style={{
				alignSelf: "end",
				...(!isNewComment
					? {
							height: isOldNotEditableComment ? "0" : "1.75rem",
							opacity: isOldNotEditableComment ? "0" : "1",
							pointerEvents: isOldNotEditableComment ? "none" : "auto",
						}
					: {}),
			}}
		>
			{maxLength && editable && isNearLimit(count, maxLength) && (
				<CharacterCounter count={count} maxLength={maxLength} />
			)}
			{onCancel && !isNewComment && <CommentCancelButton isNewComment={false} onCancel={onCancel} />}
			<CommentConfirmButton
				disabled={disabled}
				editor={editor}
				isNewComment={isNewComment}
				onConfirm={onConfirm}
				sending={sending}
			/>
			{onCancel && isNewComment && <CommentCancelButton isNewComment onCancel={onCancel} />}
		</div>
	);
});
