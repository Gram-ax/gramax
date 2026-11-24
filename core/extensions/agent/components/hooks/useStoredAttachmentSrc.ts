import useObjectUrl from "@core-ui/hooks/useObjectUrl";
import { useGetApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import useChatStore from "@ext/agent/components/store/ChatStore";
import { fetchStoredAttachment } from "@ext/agent/components/utils/fetchStoredAttachment";
import type { ChatAttachment } from "@ext/agent/core/attachmentStore";
import { useEffect, useState } from "react";

export const useStoredAttachmentSrc = (attachment: ChatAttachment) => {
	const sessionId = useChatStore((s) => s.activeSessionId);
	const getApiUrlCreator = useGetApiUrlCreator();
	const { url: src, setBlob } = useObjectUrl();
	const [blob, setLoadedBlob] = useState<Blob | null>(null);
	const [failed, setFailed] = useState(false);
	const { storagePath, mime } = attachment;

	useEffect(() => {
		const apiUrlCreator = getApiUrlCreator();
		if (!sessionId) return undefined;
		let cancelled = false;
		const load = async () => {
			const loaded = await fetchStoredAttachment(apiUrlCreator, sessionId, { storagePath, mime });
			if (cancelled) return;
			if (!loaded) return setFailed(true);
			setBlob(loaded);
			setLoadedBlob(loaded);
		};
		load().catch(() => {
			if (!cancelled) setFailed(true);
		});
		return () => {
			cancelled = true;
		};
	}, [sessionId, storagePath, mime, setBlob, getApiUrlCreator]);

	return { src, blob, failed };
};
