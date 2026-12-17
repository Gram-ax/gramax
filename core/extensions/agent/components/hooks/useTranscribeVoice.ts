import type { Dictation } from "@ext/agent/components/hooks/useDictation";
import useChatStore from "@ext/agent/components/store/ChatStore";
import type { VoiceAttachment } from "@ext/agent/components/utils/attachment";
import { useCallback } from "react";

type Args = {
	transcribe: Dictation["transcribe"];
	removeVoice: (attachment: VoiceAttachment) => void;
	insertText: (text: string) => void;
};

const isStillAttached = (storagePath: string) =>
	useChatStore.getState().attachments.some((attachment) => attachment.storagePath === storagePath);

export const useTranscribeVoice = ({ transcribe, removeVoice, insertText }: Args) =>
	useCallback(
		async (attachment: VoiceAttachment) => {
			const text = await transcribe(attachment);
			if (!text || !isStillAttached(attachment.storagePath)) return;
			insertText(text);
			removeVoice({
				...attachment,
				voice: { ...attachment.voice, transcript: text },
			});
		},
		[transcribe, removeVoice, insertText],
	);
