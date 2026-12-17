import type MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import { downloadFile } from "@core-ui/downloadResource";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import useChatStore from "@ext/agent/components/store/ChatStore";
import { fetchStoredAttachment } from "@ext/agent/components/utils/fetchStoredAttachment";
import type { ChatAttachment } from "@ext/agent/core/attachmentStore";
import t from "@ext/localization/locale/translate";
import { toast } from "@ui-kit/Toast";
import { useState } from "react";

const showDownloadError = () =>
	toast(t("file-download-error-title"), {
		status: "error",
		description: t("file-download-error-message"),
		icon: "triangle-alert",
		size: "md",
	});

export const useDownloadAttachment = (
	attachment: Pick<ChatAttachment, "storagePath" | "mime" | "originalFilename">,
	loadedBlob?: Blob | null,
) => {
	const sessionId = useChatStore((s) => s.activeSessionId);
	const apiUrlCreator = useApiUrlCreator();
	const [isDownloading, setIsDownloading] = useState(false);

	const save = (blob: Blob) => downloadFile(blob, attachment.mime as MimeTypes, attachment.originalFilename);

	const download = async () => {
		if (loadedBlob) return save(loadedBlob);
		if (!sessionId || isDownloading) return;
		setIsDownloading(true);
		try {
			const blob = await fetchStoredAttachment(apiUrlCreator, sessionId, attachment);
			if (!blob) return showDownloadError();
			save(blob);
		} catch {
			showDownloadError();
		} finally {
			setIsDownloading(false);
		}
	};

	return { download, isDownloading };
};
