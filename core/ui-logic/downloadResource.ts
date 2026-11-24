import type { ArticleProviderType } from "@ext/articleProvider/logic/ArticleProvider";
import t from "@ext/localization/locale/translate";
import { toast } from "@ui-kit/Toast";
import type Path from "../logic/FileProvider/Path/Path";
import type ApiUrlCreator from "./ApiServices/ApiUrlCreator";
import FetchService from "./ApiServices/FetchService";
import MimeTypes from "./ApiServices/Types/MimeTypes";
import type { ResourceServiceType } from "./ContextServices/ResourceService/ResourceService";

const sendError = () => {
	toast(t("file-download-error-title"), {
		status: "error",
		description: t("file-download-error-message"),
		icon: "triangle-alert",
		size: "md",
	});
};

export const downloadServiceResource = async (resources: ResourceServiceType, path: Path) => {
	try {
		const { buffer, error } = await resources.getResource(path.value);
		if (error || !buffer) return sendError();
		downloadFile(buffer, MimeTypes[path.extension] ?? path.extension, decodeURIComponent(path.nameWithExtension));
	} catch {
		sendError();
	}
};

const downloadResource = async (
	apiUrlCreator: ApiUrlCreator,
	path: Path,
	itemId?: string,
	providerType?: ArticleProviderType,
) => {
	const localizedErrorMessage = JSON.stringify({
		title: t("file-download-error-title"),
		message: t("file-download-error-message"),
	});

	try {
		const res = await FetchService.fetch(
			apiUrlCreator.getArticleResource(path.value, null, undefined, itemId, providerType),
			localizedErrorMessage,
			undefined,
			undefined,
			false,
		);
		if (!res.ok) return sendError();
		const extension = path.extension;
		downloadFile(await res.blob(), MimeTypes[extension] ?? extension, decodeURIComponent(path.nameWithExtension));
	} catch (_) {
		sendError();
	}
};

export const downloadFile = (fileData, mimeType: MimeTypes, fileName: string) => {
	const blob = new Blob([fileData], { type: mimeType });
	const url = URL.createObjectURL(blob);
	const a = document.createElement("a");
	a.href = url;
	a.download = fileName;
	document.body.appendChild(a);
	a.click();
	document.body.removeChild(a);
	URL.revokeObjectURL(url);
};

export default downloadResource;
