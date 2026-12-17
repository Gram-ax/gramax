import type { AttachFiles } from "@ext/agent/components/hooks/useAttachFiles";
import useChatStore from "@ext/agent/components/store/ChatStore";
import type { VoiceAttachment } from "@ext/agent/components/utils/attachment";
import { useCallback, useEffect, useState } from "react";

export type PendingVoiceRemoval = { sessionId: string; attachment: VoiceAttachment; index: number };

type Args = Pick<AttachFiles, "dropAttachment" | "restoreAttachment" | "deleteAttachmentFile">;

export const usePendingVoiceRemovals = ({ dropAttachment, restoreAttachment, deleteAttachmentFile }: Args) => {
	const [pending, setPending] = useState<PendingVoiceRemoval[]>([]);
	const activeSessionId = useChatStore((s) => s.activeSessionId);

	const remove = useCallback(
		(attachment: VoiceAttachment) => {
			const { activeSessionId: sessionId, attachments } = useChatStore.getState();
			if (!sessionId) return;
			const index = attachments.findIndex(({ storagePath }) => storagePath === attachment.storagePath);
			dropAttachment(attachment);
			setPending((prev) => [...prev, { sessionId, attachment, index }]);
		},
		[dropAttachment],
	);

	const undo = useCallback(
		(removal: PendingVoiceRemoval) => {
			restoreAttachment(removal.attachment, removal.index);
			setPending((prev) => prev.filter((item) => item !== removal));
		},
		[restoreAttachment],
	);

	const commit = useCallback(
		(removal: PendingVoiceRemoval) => {
			deleteAttachmentFile(removal.sessionId, removal.attachment);
			setPending((prev) => prev.filter((item) => item !== removal));
		},
		[deleteAttachmentFile],
	);

	const commitAll = useCallback(() => {
		for (const removal of pending) deleteAttachmentFile(removal.sessionId, removal.attachment);
		setPending([]);
	}, [pending, deleteAttachmentFile]);

	useEffect(() => {
		const stale = pending.filter((removal) => removal.sessionId !== activeSessionId);
		if (!stale.length) return;
		for (const removal of stale) deleteAttachmentFile(removal.sessionId, removal.attachment);
		setPending((prev) => prev.filter((removal) => !stale.includes(removal)));
	}, [activeSessionId, pending, deleteAttachmentFile]);

	return { pending, remove, undo, commit, commitAll };
};
