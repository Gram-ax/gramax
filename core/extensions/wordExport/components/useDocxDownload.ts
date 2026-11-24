import FetchService from "@core-ui/ApiServices/FetchService";
import MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import { downloadFile } from "@core-ui/downloadResource";
import { usePlatform } from "@core-ui/hooks/usePlatform";
import { useGetApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import type { ExportParams } from "@ext/export/ExportParams";
import { useEffect, useRef, useState } from "react";

/** Builds the DOCX on the backend and hands it to the browser; a closed dialog drops a download still running. */
export const useDocxDownload = (fileName: string, isCategory: boolean, itemRefPath: string) => {
	const getApiUrlCreator = useGetApiUrlCreator();
	const { isDocportal, isStatic } = usePlatform();
	const [isExporting, setIsExporting] = useState(false);
	const abortRef = useRef<AbortController>(null);

	useEffect(() => () => abortRef.current?.abort(), []);

	const download = async (params: ExportParams) => {
		abortRef.current?.abort();
		const controller = new AbortController();
		abortRef.current = controller;
		setIsExporting(true);

		try {
			const url = getApiUrlCreator().getWordSaveUrl(isCategory, itemRefPath, params);
			const res = await FetchService.fetch(
				url,
				undefined,
				undefined,
				undefined,
				true,
				undefined,
				controller.signal,
			);
			if (!res.ok || controller.signal.aborted) return false;
			downloadFile(isDocportal || isStatic ? await res.buffer() : res.body, MimeTypes.docx, fileName);
			return true;
		} catch (error) {
			if (controller.signal.aborted) return false;
			throw error;
		} finally {
			if (!controller.signal.aborted) setIsExporting(false);
		}
	};

	const cancel = () => abortRef.current?.abort();

	return { isExporting, download, cancel };
};
