import { COMMENT_MAX_LENGTH } from "@ext/enterprise/feedback/logic/commentMarkup";
import type { DiscussionReader } from "@ext/enterprise/feedback/types";
import { CommentMessage } from "@ext/markdown/elements/comment/edit/components/Popover/CommentMessage";
import type { JSONContent } from "@tiptap/core";
import { type ReactNode, useCallback, useMemo, useRef, useState } from "react";

interface DiscussionComposerProps {
	me: DiscussionReader;
	onSubmit: (content: JSONContent[]) => Promise<boolean>;
	quote?: ReactNode;
	placeholder?: string;
	autofocus?: boolean;
	onCancel?: () => void;
}

export const DiscussionComposer = ({
	me,
	onSubmit,
	quote,
	placeholder,
	autofocus,
	onCancel,
}: DiscussionComposerProps) => {
	const [round, setRound] = useState(0);
	// The comment editor keeps the handler it was created with for Ctrl+Enter, so the latest one is read at call time.
	const latestSubmit = useRef(onSubmit);
	latestSubmit.current = onSubmit;
	const user = useMemo(() => ({ mail: "", name: me.name }), [me.name]);

	const onConfirm = useCallback(async (_: number, content: JSONContent[]) => {
		if (await latestSubmit.current(content)) setRound((count) => count + 1);
	}, []);

	return (
		<CommentMessage
			autofocus={autofocus ? "end" : false}
			avatarId={me.authorKey}
			className="rounded-lg border-0 bg-primary-bg py-3 pl-3 pr-2"
			editable
			index={0}
			key={round}
			maxLength={COMMENT_MAX_LENGTH}
			onCancel={onCancel}
			onConfirm={onConfirm}
			placeholder={placeholder}
			quote={quote}
			showName={false}
			user={user}
		/>
	);
};
