import type { ClientCatalogProps } from "@core/SitePresenter/SitePresenter";
import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import ArticleViewService from "@core-ui/ContextServices/views/articleView/ArticleViewService";
import type { PdfExportProgress, PdfPrintParams } from "@ext/print/types";
import { nextFrame } from "@ext/print/utils/pagination/scheduling";
import PrintView from "./PrintView";

export const startPdfPrint = async ({
	apiUrlCreator,
	catalogProps,
	signal,
	isCategory,
	itemPath,
	params,
	print,
	onComplete,
	onError,
	onProgress,
}: {
	apiUrlCreator: ApiUrlCreator;
	catalogProps: ClientCatalogProps;
	signal: AbortSignal;
	isCategory: boolean;
	itemPath: string;
	params: PdfPrintParams;
	print?: () => Promise<void>;
	onComplete: () => void;
	onError: (error: Error) => void;
	onProgress: (progress: PdfExportProgress) => void;
}) => {
	await nextFrame();
	if (signal.aborted) return;
	ArticleViewService.setBottomView(() => (
		<PrintView
			apiUrlCreator={apiUrlCreator}
			catalogProps={catalogProps}
			exportSignal={signal}
			isCategory={isCategory}
			itemPath={itemPath}
			onComplete={onComplete}
			onError={onError}
			onProgress={onProgress}
			params={params}
			print={print}
		/>
	));
};
