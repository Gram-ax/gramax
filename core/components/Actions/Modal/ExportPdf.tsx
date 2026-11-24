import ExportOptionsFields, { DescriptionWithLink } from "@components/Actions/Modal/ExportOptions/ExportOptionsFields";
import { getExportScope, useExportForm } from "@components/Actions/Modal/ExportOptions/useExportForm";
import type { ClientCatalogProps } from "@core/SitePresenter/SitePresenter";
import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import ArticleViewService from "@core-ui/ContextServices/views/articleView/ArticleViewService";
import t from "@ext/localization/locale/translate";
import PrintView from "@ext/print/components/PrintView";
import { useExportPdf } from "@ext/print/components/useExportPdf";
import { usePdfFile } from "@ext/print/components/usePdfFile";
import type { PdfPrintParams } from "@ext/print/types";
import { nextFrame } from "@ext/print/utils/pagination/scheduling";
import { Alert, AlertIcon, AlertTitle } from "@ui-kit/Alert";
import { Button } from "@ui-kit/Button";
import { Dialog, DialogBody, DialogContent } from "@ui-kit/Dialog";
import { Form, FormFooter, FormHeader, FormStack } from "@ui-kit/Form";
import { Loader } from "@ui-kit/Loader";
import { type DOMAttributes, useRef } from "react";

interface ExportPdfProps {
	onClose?: () => void;
	catalogProps: ClientCatalogProps;
	itemRefPath: string;
	isCategory: boolean;
	isCategoryItem: boolean;
	title: string;
	apiUrlCreator: ApiUrlCreator;
	templates: string[];
}

const ExportPdf = (props: ExportPdfProps) => {
	const { templates, onClose, isCategory, isCategoryItem, catalogProps, itemRefPath, title, apiUrlCreator } = props;
	const pdfFile = usePdfFile(title);
	const {
		open,
		isExporting,
		isChoosingDestination,
		chooseDestination,
		progressLabel,
		handleProgress,
		handleComplete,
		handleError,
		onOpenChange,
		setIsExporting,
		cancelTaskRef,
	} = useExportPdf({ onClose, savesToFile: pdfFile !== null });
	const exportAbortRef = useRef<AbortController | null>(null);
	const type = getExportScope(itemRefPath, isCategory);
	const { form, useTemplate, onUseTemplateChange, toExportParams } = useExportForm("exportPdfProps", type, templates);

	const exportPdf = form.handleSubmit(async (values) => {
		const destination =
			pdfFile &&
			(await chooseDestination(() => pdfFile.chooseDestination(() => void exportPdf())).catch(handleError));
		if (pdfFile && !destination) return;

		const exportParams: PdfPrintParams = toExportParams(values);
		exportAbortRef.current?.abort();
		cancelTaskRef.current?.();

		const exportController = new AbortController();
		exportAbortRef.current = exportController;

		setIsExporting(true);
		handleProgress({ stage: "exporting", ratio: 0 });
		await nextFrame();
		ArticleViewService.setBottomView(() => (
			<PrintView
				apiUrlCreator={apiUrlCreator}
				catalogProps={catalogProps}
				exportSignal={exportController.signal}
				isCategory={isCategory}
				itemPath={itemRefPath}
				onCancelRef={(fn) => {
					if (!fn) {
						cancelTaskRef.current = null;
						exportAbortRef.current = null;
						return;
					}

					cancelTaskRef.current = () => {
						const controller = exportAbortRef.current;
						if (controller && !controller.signal.aborted) {
							controller.abort();
						}
						fn();
					};
				}}
				onComplete={
					destination
						? () => {
								handleComplete();
								pdfFile.showSaved(destination);
							}
						: handleComplete
				}
				onError={handleError}
				onProgress={handleProgress}
				params={exportParams}
				print={destination ? () => pdfFile.save(destination) : undefined}
			/>
		));
	});

	const formSubmit: DOMAttributes<HTMLFormElement>["onSubmit"] = (event) => {
		if (isExporting) {
			event?.preventDefault?.();
			return;
		}

		void exportPdf(event);
	};

	return (
		<Dialog className="print:hidden" onOpenChange={onOpenChange} open={open}>
			<DialogContent data-modal-root>
				<Form asChild {...form}>
					<form className="contents ui-kit" onSubmit={formSubmit}>
						<FormHeader
							description={
								<DescriptionWithLink
									link="https://gram.ax/resources/docs/collaboration/export-docx-pdf/app"
									text={t("export.form.description")}
								/>
							}
							icon="file-text"
							title={t(`export.pdf.form.title.${type}`)}
						/>
						<DialogBody>
							<FormStack>
								<div className="flex flex-col gap-6">
									<ExportOptionsFields
										articleTitleDescription={t("export.pdf.form.articleTitleDescription")}
										disabled={isExporting}
										form={form}
										frontPages={{ tocPageDescription: t("export.pdf.form.tocPageDescription") }}
										isCategoryItem={isCategoryItem}
										onUseTemplateChange={onUseTemplateChange}
										scope={type}
										templateDescription={t("export.pdf.form.templateDescription")}
										templateDocsLink="https://gram.ax/resources/docs/collaboration/export-docx-pdf/add-custom-template/pdf"
										templates={templates}
										useTemplate={useTemplate}
									/>
									{!pdfFile && (
										<Alert>
											<AlertIcon icon="file" />
											<AlertTitle className="font-normal">
												{t("export.pdf.form.printDialog")}
											</AlertTitle>
										</Alert>
									)}
								</div>
							</FormStack>
						</DialogBody>
						<FormFooter
							className="flex flex-col gap-4"
							primaryButton={
								<Button
									disabled={isExporting || isChoosingDestination}
									startIcon={!isExporting ? (pdfFile ? "download" : "printer") : null}
									type="submit"
									variant="primary"
								>
									{!isExporting ? (
										t(pdfFile ? "export.pdf.form.savePdf" : "export.pdf.form.openPrint")
									) : (
										<div className="flex flex-row items-center">
											<Loader className="pl-1 text-inverse" />
											<span className="text-sm">{progressLabel}</span>
										</div>
									)}
								</Button>
							}
							secondaryButton={
								<Button onClick={() => onOpenChange(false)} type="button" variant="outline">
									{t("close")}
								</Button>
							}
						/>
					</form>
				</Form>
			</DialogContent>
		</Dialog>
	);
};

export default ExportPdf;
