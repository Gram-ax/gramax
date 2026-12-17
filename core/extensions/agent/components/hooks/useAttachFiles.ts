import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import FetchService from "@core-ui/ApiServices/FetchService";
import Method from "@core-ui/ApiServices/Types/Method";
import MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import { useGetApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import useChatStore from "@ext/agent/components/store/ChatStore";
import { agentConfig } from "@ext/agent/core/agentConfig";
import { AgentAttachmentStore, type StoredAttachment, type VoiceMessageInfo } from "@ext/agent/core/attachmentStore";
import { type Dispatch, type SetStateAction, useCallback, useMemo, useRef, useState } from "react";
import { AgentFileErrorType } from "../utils/agentErrorMessages";

const getAttachmentError = (file: File): AgentFileErrorType | null => {
	try {
		AgentAttachmentStore.assertAttachmentExtension(file.name);
	} catch {
		return AgentFileErrorType.InvalidFormat;
	}
	return null;
};

const uploadAttachment = async (
	apiUrlCreator: ApiUrlCreator,
	sessionId: string,
	file: File,
): Promise<StoredAttachment | null> => {
	const url = apiUrlCreator.getAgentSessionUploadAttachmentUrl(
		sessionId,
		file.name,
		file.type || "application/octet-stream",
	);
	try {
		const data = Buffer.from(await file.arrayBuffer());
		const res = await FetchService.fetch(url, { data } as unknown as BodyInit, MimeTypes.text, Method.POST, false);
		if (!res.ok) return null;
		return await res.json();
	} catch {
		return null;
	}
};

const deleteAttachment = (apiUrlCreator: ApiUrlCreator, sessionId: string, attachment: StoredAttachment) =>
	void FetchService.fetch(apiUrlCreator.getAgentSessionDeleteAttachmentUrl(sessionId, attachment.storagePath));

export const useAttachFiles = (
	attachments: StoredAttachment[],
	onAttachmentsChange: Dispatch<SetStateAction<StoredAttachment[]>>,
) => {
	const getApiUrlCreator = useGetApiUrlCreator();
	const [fileError, setFileError] = useState<AgentFileErrorType | null>(null);
	const pendingCountRef = useRef(0);

	const attachFiles = useCallback(
		async (files: File[], voice?: VoiceMessageInfo): Promise<StoredAttachment[]> => {
			const apiUrlCreator = getApiUrlCreator();
			const errors = files.map(getAttachmentError);
			const valid = files.filter((_, i) => !errors[i]);
			const freeSlots = agentConfig.maxAttachments - attachments.length - pendingCountRef.current;
			const accepted = valid.slice(0, Math.max(freeSlots, 0));
			const limitError = accepted.length < valid.length ? AgentFileErrorType.TooMany : null;
			setFileError(errors.find(Boolean) ?? limitError);
			const sessionId = useChatStore.getState().activeSessionId;
			if (!accepted.length || !sessionId) return [];

			pendingCountRef.current += accepted.length;
			try {
				const uploaded = await Promise.all(
					accepted.map((file) => uploadAttachment(apiUrlCreator, sessionId, file)),
				);
				const saved = uploaded
					.filter((attachment): attachment is StoredAttachment => attachment !== null)
					.map((attachment) => (voice ? { ...attachment, voice } : attachment));
				if (saved.length < uploaded.length) setFileError(AgentFileErrorType.UploadFailed);
				if (useChatStore.getState().activeSessionId !== sessionId) {
					for (const attachment of saved) deleteAttachment(apiUrlCreator, sessionId, attachment);
					return [];
				}
				onAttachmentsChange((prev) => [...prev, ...saved]);
				return saved;
			} finally {
				pendingCountRef.current -= accepted.length;
			}
		},
		[attachments.length, onAttachmentsChange, getApiUrlCreator],
	);

	const dropAttachment = useCallback(
		(attachment: StoredAttachment) =>
			onAttachmentsChange((prev) => prev.filter(({ storagePath }) => storagePath !== attachment.storagePath)),
		[onAttachmentsChange],
	);

	const restoreAttachment = useCallback(
		(attachment: StoredAttachment, index: number) =>
			onAttachmentsChange((prev) => [...prev.slice(0, index), attachment, ...prev.slice(index)]),
		[onAttachmentsChange],
	);

	const deleteAttachmentFile = useCallback(
		(sessionId: string, attachment: StoredAttachment) =>
			deleteAttachment(getApiUrlCreator(), sessionId, attachment),
		[getApiUrlCreator],
	);

	const detachFile = useCallback(
		(attachment: StoredAttachment) => {
			const sessionId = useChatStore.getState().activeSessionId;
			dropAttachment(attachment);
			if (sessionId) deleteAttachmentFile(sessionId, attachment);
		},
		[dropAttachment, deleteAttachmentFile],
	);

	const isAttaching = useCallback(() => pendingCountRef.current > 0, []);

	return useMemo(
		() => ({
			attachFiles,
			detachFile,
			dropAttachment,
			restoreAttachment,
			deleteAttachmentFile,
			isAttaching,
			fileError,
			setFileError,
		}),
		[attachFiles, detachFile, dropAttachment, restoreAttachment, deleteAttachmentFile, isAttaching, fileError],
	);
};
export type AttachFiles = ReturnType<typeof useAttachFiles>;
