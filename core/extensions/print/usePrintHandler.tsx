import ArticleViewService from "@core-ui/ContextServices/views/articleView/ArticleViewService";
import { useGetApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import PrintView from "@ext/print/components/PrintView";
import type { CliOnProgress, PdfExportProgress, PdfPrintParams } from "@ext/print/types";
import { useEffect } from "react";

const wrapCliOnProgress = (cliOnProgress?: CliOnProgress) => (p: PdfExportProgress) => {
	if (p?.cliMessage) {
		cliOnProgress?.(p.cliMessage);
	}
};

const usePrintHandler = (isFirstLoad: boolean) => {
	const catalogProps = useCatalogPropsStore((state) => state.data);
	const getApiUrlCreator = useGetApiUrlCreator();

	useEffect(() => {
		const apiUrlCreator = getApiUrlCreator();
		if (!isFirstLoad) return;
		const printCatalog = (
			onProgress?: CliOnProgress,
			params: PdfPrintParams = { titlePage: true, tocPage: true, titleNumber: true },
		) => {
			const progressBridge = wrapCliOnProgress(onProgress);

			ArticleViewService.setBottomView(() => (
				<PrintView
					apiUrlCreator={apiUrlCreator}
					catalogProps={catalogProps}
					isCategory={true}
					itemPath={null}
					onProgress={progressBridge}
					openPrint={false}
					params={params}
					throttleUnits={1}
				/>
			));
		};
		Object.assign(window, { gramaxPrintCatalog: printCatalog });
	}, [isFirstLoad, getApiUrlCreator, catalogProps]);
};

export default usePrintHandler;
