import resolveFrontendModule from "@app/resolveModule/frontend";
import ErrorConfirmService from "@ext/errorHandlers/client/ErrorConfirmService";
import { showExportSavedToast } from "@ext/export/showExportSavedToast";
import t from "@ext/localization/locale/translate";
import { pdfSaveFailed } from "@ext/print/errors/PdfSaveFailed";

// Characters a file name cannot hold on Windows; macOS forbids `/` and `:` of them.
const fileNameOf = (title: string) => title.replace(/[\\/:*?"<>|]/g, "-");

/** The export writes the PDF file itself where the platform can (macOS and Windows desktop); elsewhere null — the print dialog stays. */
export const createPdfFileSaver = (title: string) => {
	const saver = resolveFrontendModule("pdfFileSaver")();
	if (!saver) return null;

	return {
		chooseDestination: async (chooseAgain: () => void): Promise<string | null> => {
			const destination = await saver.chooseDestination(`${fileNameOf(title)}.pdf`);
			if (destination.kind === "notWritable")
				ErrorConfirmService.notify(pdfSaveFailed(destination.path, destination.reason, chooseAgain));
			return destination.kind === "chosen" ? destination.path : null;
		},
		save: saver.save,
		showSaved: (path: string) =>
			showExportSavedToast({
				title: t("export.pdf.saved.title"),
				path,
				showInFolderLabel: t("export.pdf.saved.showInFolder"),
				showInFolder: saver.showInFolder,
			}),
	};
};
