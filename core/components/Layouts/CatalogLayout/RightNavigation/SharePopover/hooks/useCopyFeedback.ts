import { tryCopyToClipboard } from "@core-ui/utils/clipboard";
import { useCallback, useEffect, useRef } from "react";
import { useTransientFlag } from "./useTransientFlag";

export const useCopyFeedback = (url: string) => {
	const [isCopied, showCopied, resetCopied] = useTransientFlag(1500);
	const copiedUrl = useRef<string | null>(null);
	const currentUrl = useRef(url);
	currentUrl.current = url;

	useEffect(() => {
		if (copiedUrl.current !== url) {
			copiedUrl.current = null;
			resetCopied();
		}
	}, [url, resetCopied]);

	const onCopy = useCallback(async () => {
		if ((await tryCopyToClipboard(url, { showPopover: false })) && currentUrl.current === url) {
			copiedUrl.current = url;
			showCopied();
		}
	}, [url, showCopied]);

	return { isCopied: isCopied && copiedUrl.current === url, onCopy };
};
