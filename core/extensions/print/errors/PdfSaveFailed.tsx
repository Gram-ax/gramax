import Path from "@core/FileProvider/Path/Path";
import { ErrorDialog } from "@ext/errorHandlers/client/components/ErrorDialog";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import type { GetErrorComponentProps } from "@ext/errorHandlers/logic/GetErrorComponent";
import t from "@ext/localization/locale/translate";
import { tCode } from "@ext/localization/locale/translateTemplate";

export const PDF_SAVE_FAILED = "pdf-save-failed";

export const pdfSaveFailed = (path: string, reason: string, chooseAnotherLocation: () => void) => {
	const name = new Path(path).nameWithExtension;
	return new DefaultError(
		t("export.pdf.saveError.diagnosis", { name }),
		new Error(reason),
		{ errorCode: PDF_SAVE_FAILED, name, chooseAnotherLocation },
		true,
		t("export.pdf.saveError.title"),
	);
};

const PdfSaveFailedError = ({ error, onCancelClick }: GetErrorComponentProps) => {
	const chooseAnotherLocation = () => {
		onCancelClick();
		error.props.chooseAnotherLocation();
	};

	return (
		<ErrorDialog
			error={error}
			kind="user-action"
			onCancelClick={onCancelClick}
			primaryButton={{ text: t("export.pdf.saveError.chooseAnotherLocation"), onClick: chooseAnotherLocation }}
			secondaryButton={{ text: t("close"), onClick: onCancelClick }}
			title={t("export.pdf.saveError.title")}
		>
			<p>{tCode("export.pdf.saveError.diagnosis", { name: error.props.name })}</p>
			<p>{t("export.pdf.saveError.recipe")}</p>
		</ErrorDialog>
	);
};

export default PdfSaveFailedError;
