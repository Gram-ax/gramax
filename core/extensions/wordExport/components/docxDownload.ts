import resolveFrontendModule from "@app/resolveModule/frontend";
import Path from "@core/FileProvider/Path/Path";
import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import FetchService from "@core-ui/ApiServices/FetchService";
import MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import { downloadFile } from "@core-ui/downloadResource";
import ErrorConfirmService from "@ext/errorHandlers/client/ErrorConfirmService";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import type { ExportParams } from "@ext/export/ExportParams";
import { showExportSavedToast } from "@ext/export/showExportSavedToast";
import type { UnsupportedElements } from "@ext/import/model/UnsupportedElements";
import t from "@ext/localization/locale/translate";

// Characters a file name cannot hold on Windows; macOS forbids `/` and `:` of them.
const INVALID_FILE_NAME_CHARS = /[\\/:*?"<>|]/g;

const sanitizeDocxStem = (name: string) =>
	name
		.trim()
		.replace(INVALID_FILE_NAME_CHARS, "-")
		.replace(/\.docx$/i, "")
		.replace(/^[.\s]+/, "")
		.trim();

export const resolveDocxFileName = (title: string, fallback: string) => {
	const stem = sanitizeDocxStem(title) || sanitizeDocxStem(fallback) || "document";
	return `${stem}.docx`;
};

const formatDocxFileName = (name: string) => `${sanitizeDocxStem(name) || "document"}.docx`;

const toBytes = (data: unknown): Uint8Array => {
	if (ArrayBuffer.isView(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
	if (data instanceof ArrayBuffer) return new Uint8Array(data);
	if (typeof data === "string") return new TextEncoder().encode(data);
	return new Uint8Array(data as ArrayBufferLike);
};

type DocxDownloadContext = {
	apiUrlCreator: ApiUrlCreator;
	isBufferPlatform: boolean;
	fileName: string;
	isCategory: boolean;
	itemRefPath: string;
};

/** `null` when the check was cancelled. */
export const findUnsupportedDocxElements = async (
	{
		apiUrlCreator,
		isCategory,
		itemRefPath,
	}: Pick<DocxDownloadContext, "apiUrlCreator" | "isCategory" | "itemRefPath">,
	signal: AbortSignal,
): Promise<UnsupportedElements[] | null> => {
	try {
		const url = apiUrlCreator.getErrorWordElementsUrl(isCategory, itemRefPath);
		const res = await FetchService.fetch<UnsupportedElements[]>(
			url,
			undefined,
			undefined,
			undefined,
			true,
			undefined,
			signal,
		);
		if (signal.aborted) return null;
		return res.ok ? await res.json() : [];
	} catch (error) {
		if (signal.aborted) return null;
		throw error;
	}
};

/** Builds the DOCX on the backend and writes it to the chosen file on desktop or hands it to the browser. */
export const downloadDocxFile = async (
	{ apiUrlCreator, isBufferPlatform, fileName, isCategory, itemRefPath }: DocxDownloadContext,
	params: ExportParams,
	signal: AbortSignal,
): Promise<boolean> => {
	const formattedName = formatDocxFileName(fileName);
	const docxFileSaver = resolveFrontendModule("docxFileSaver")();
	let destination: string | null = null;
	if (docxFileSaver) {
		destination = await docxFileSaver.chooseDestination(formattedName);
		if (!destination || signal.aborted) return false;
	}

	try {
		const url = apiUrlCreator.getWordSaveUrl(isCategory, itemRefPath, params);
		const res = await FetchService.fetch(url, undefined, undefined, undefined, true, undefined, signal);
		if (!res.ok || signal.aborted) return false;

		const data = isBufferPlatform ? await res.buffer() : res.body;
		if (signal.aborted) return false;

		if (docxFileSaver && destination) {
			try {
				await docxFileSaver.save(destination, toBytes(data));
			} catch (error) {
				ErrorConfirmService.notify(
					new DefaultError(
						t("export.docx.saveError.message", { name: new Path(destination).nameWithExtension }),
						error instanceof Error ? error : new Error(String(error)),
						{ showCause: true },
						false,
						t("export.docx.saveError.title"),
					),
				);
				return false;
			}
			showExportSavedToast({
				title: t("export.docx.saved.title"),
				path: destination,
				showInFolderLabel: t("export.docx.saved.showInFolder"),
				showInFolder: docxFileSaver.showInFolder,
			});
			return true;
		}

		downloadFile(data, MimeTypes.docx, formattedName);
		return true;
	} catch (error) {
		if (signal.aborted) return false;
		throw error;
	}
};
