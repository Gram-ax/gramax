import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import { useCallback, useEffect, useRef, useState } from "react";

export const useDownloadAsZip = () => {
	// The corrupt-catalog dialog uses this outside a `CatalogStoreProvider`, where `data` is undefined.
	const catalogName = useCatalogPropsStore((state) => state.data?.name);
	const [isDownloading, setIsDownloading] = useState(false);
	const abortRef = useRef<AbortController | null>(null);

	useEffect(() => () => abortRef.current?.abort(), []);

	const download = useCallback(async () => {
		abortRef.current?.abort();
		const controller = new AbortController();
		abortRef.current = controller;
		setIsDownloading(true);
		try {
			await window.debug.zip(catalogName, { signal: controller.signal });
		} finally {
			if (abortRef.current === controller) {
				abortRef.current = null;
				setIsDownloading(false);
			}
		}
	}, [catalogName]);

	return {
		download,
		isDownloading,
	};
};
