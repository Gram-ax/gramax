import { useExportForm } from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/hooks/useExportForm";
import type { ExportLevel } from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/model/sharePopoverPreferences";
import type { ExportParams } from "@ext/export/ExportParams";
import t from "@ext/localization/locale/translate";
import { Form } from "@ui-kit/Form";
import { ExportOptionsFields } from "./ExportOptionsFields";

export const ExportOptions = ({
	format,
	scope,
	isCategoryItem,
	templates,
	disabled,
	onSubmit,
}: {
	format: "pdf" | "docx";
	scope: ExportLevel;
	isCategoryItem: boolean;
	templates: string[];
	disabled: boolean;
	onSubmit: (params: ExportParams) => void;
}) => {
	const { form, useTemplate, onUseTemplateChange, toExportParams } = useExportForm(
		format === "pdf" ? "exportPdfProps" : "exportDocxProps",
		scope,
		templates,
	);

	const submit = form.handleSubmit((values) => onSubmit(toExportParams(values)));

	return (
		<Form className="border-none bg-transparent" {...form}>
			<form className="space-y-3 lg:space-y-4" id="share-export-form" onSubmit={(event) => void submit(event)}>
				<ExportOptionsFields
					disabled={disabled}
					form={form}
					isCategoryItem={isCategoryItem}
					onUseTemplateChange={onUseTemplateChange}
					scope={scope}
					templateDescription={t(
						format === "pdf"
							? "export.pdf.form.templateDescription"
							: "export.docx.form.templateDescription",
					)}
					templateDocsLink={`https://gram.ax/resources/docs/collaboration/export-docx-pdf/add-custom-template/${format}`}
					templateLabel={format === "docx" ? (value) => value.split(".")[0] : (value) => value}
					templates={templates}
					useTemplate={useTemplate}
					withFrontPages={format === "pdf"}
				/>
			</form>
		</Form>
	);
};
