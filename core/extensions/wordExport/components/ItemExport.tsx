import type ExportDocx from "@components/Actions/Modal/ExportDocx";
import type ExportPdf from "@components/Actions/Modal/ExportPdf";
import Icon from "@components/Atoms/Icon";
import ModalToOpenService from "@core-ui/ContextServices/ModalToOpenService/ModalToOpenService";
import ModalToOpen from "@core-ui/ContextServices/ModalToOpenService/model/ModalsToOpen";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import t from "@ext/localization/locale/translate";
import { DropdownMenuItem } from "@ui-kit/Dropdown";
import type { ComponentProps } from "react";

interface ItemExportProps {
	fileName: string;
	title: string;
	itemRefPath?: string;
	isCategory?: boolean;
	isCategoryItem?: boolean;
}

interface ExportProps extends ItemExportProps {
	exportFormat: ExportFormat;
}

export enum ExportFormat {
	pdf = "pdf",
	docx = "docx",
	"beta-pdf" = "beta-pdf",
	"legacy-pdf" = "legacy-pdf",
}

const DocxExportButton = ({ fileName, itemRefPath, isCategory, isCategoryItem }: ItemExportProps) => {
	const wordTemplates = PageDataContextService.value.wordTemplates;

	const onClick = () => {
		ModalToOpenService.setValue<ComponentProps<typeof ExportDocx>>(ModalToOpen.ExportDocx, {
			onClose: () => ModalToOpenService.resetValue(),
			itemRefPath,
			isCategory,
			isCategoryItem,
			fileName,
			templates: wordTemplates,
		});
	};

	return (
		<DropdownMenuItem onSelect={onClick}>
			<Icon code="file-text" />
			{itemRefPath
				? isCategory
					? t("export.docx.category")
					: t("export.docx.article")
				: t("export.docx.catalog")}
		</DropdownMenuItem>
	);
};

const PdfExportButton = ({ itemRefPath, isCategory, isCategoryItem, title }: ItemExportProps) => {
	const catalogProps = useCatalogPropsStore((state) => state.data);
	const apiUrlCreator = useApiUrlCreator();
	const pdfTemplates = PageDataContextService.value.pdfTemplates;

	const onClick = () => {
		ModalToOpenService.setValue<ComponentProps<typeof ExportPdf>>(ModalToOpen.ExportPdf, {
			onClose: () => ModalToOpenService.resetValue(),
			catalogProps,
			itemRefPath,
			isCategory,
			isCategoryItem,
			title,
			apiUrlCreator,
			templates: pdfTemplates,
		});
	};

	return (
		<DropdownMenuItem onSelect={onClick}>
			<Icon code="file-text" />
			{itemRefPath ? (isCategory ? t("export.pdf.category") : t("export.pdf.article")) : t("export.pdf.catalog")}
		</DropdownMenuItem>
	);
};

export default ({ exportFormat, ...props }: ExportProps) =>
	exportFormat === ExportFormat.pdf ? <PdfExportButton {...props} /> : <DocxExportButton {...props} />;
