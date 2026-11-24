import ExportOptionsFields, { DescriptionWithLink } from "@components/Actions/Modal/ExportOptions/ExportOptionsFields";
import { getExportScope, useExportForm } from "@components/Actions/Modal/ExportOptions/useExportForm";
import t from "@ext/localization/locale/translate";
import UnsupportedElementsAlert from "@ext/wordExport/components/UnsupportedElementsAlert";
import { useDocxDownload } from "@ext/wordExport/components/useDocxDownload";
import { Button } from "@ui-kit/Button";
import { Dialog, DialogBody, DialogContent } from "@ui-kit/Dialog";
import { Form, FormFooter, FormHeader, FormStack } from "@ui-kit/Form";
import { Loader } from "@ui-kit/Loader";

interface ExportDocxProps {
	onClose: () => void;
	itemRefPath: string;
	isCategory: boolean;
	isCategoryItem: boolean;
	fileName: string;
	templates: string[];
}

const templateLabel = (template: string) => template.split(".")[0];

const ExportDocx = (props: ExportDocxProps) => {
	const { onClose, itemRefPath, isCategory, isCategoryItem, fileName, templates } = props;
	const scope = getExportScope(itemRefPath, isCategory);
	const { form, useTemplate, onUseTemplateChange, toExportParams } = useExportForm(
		"exportDocxProps",
		scope,
		templates,
	);
	const { isExporting, download, cancel } = useDocxDownload(fileName, isCategory, itemRefPath);

	const close = () => {
		cancel();
		onClose();
	};

	const exportDocx = form.handleSubmit(async (values) => {
		if (await download(toExportParams(values))) onClose();
	});

	return (
		<Dialog onOpenChange={(open) => !open && close()} open>
			<DialogContent data-modal-root>
				<Form asChild {...form}>
					<form
						className="contents ui-kit"
						onSubmit={(event) => (isExporting ? event.preventDefault() : void exportDocx(event))}
					>
						<FormHeader
							description={
								<DescriptionWithLink
									link="https://gram.ax/resources/docs/collaboration/export-docx-pdf/app"
									text={t("export.form.description")}
								/>
							}
							icon="file-text"
							title={t(`export.docx.form.title.${scope}`)}
						/>
						<DialogBody>
							<FormStack>
								<div className="flex flex-col gap-6">
									<ExportOptionsFields
										articleTitleDescription={t("export.docx.form.articleTitleDescription")}
										disabled={isExporting}
										form={form}
										isCategoryItem={isCategoryItem}
										onUseTemplateChange={onUseTemplateChange}
										scope={scope}
										templateDescription={t("export.docx.form.templateDescription")}
										templateDocsLink="https://gram.ax/resources/docs/collaboration/export-docx-pdf/add-custom-template/docx"
										templateLabel={templateLabel}
										templates={templates}
										useTemplate={useTemplate}
									/>
									<UnsupportedElementsAlert isCategory={isCategory} itemRefPath={itemRefPath} />
								</div>
							</FormStack>
						</DialogBody>
						<FormFooter
							primaryButton={
								<Button
									disabled={isExporting}
									startIcon={isExporting ? null : "download"}
									type="submit"
									variant="primary"
								>
									{isExporting ? (
										<div className="flex flex-row items-center">
											<Loader className="pl-1 text-inverse" />
											<span className="text-sm">{t("export.docx.form.exporting")}</span>
										</div>
									) : (
										t("export.docx.form.download")
									)}
								</Button>
							}
							secondaryButton={
								<Button onClick={close} type="button" variant="outline">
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

export default ExportDocx;
