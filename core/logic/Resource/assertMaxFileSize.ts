import { getExecutingEnvironment } from "@app/resolveModule/env";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import t from "@ext/localization/locale/translate";

export const MAX_FILE_SIZE_MB = 500;
export const MAX_FILE_SIZE = MAX_FILE_SIZE_MB * 1024 ** 2;

/** The web app's git (LFS clean, push) takes a file whole inside a wasm heap of under 3 GiB; the desktop has no limit. */
export const isVideoSizeLimited = (): boolean => getExecutingEnvironment() === "web";

function assertMaxFileSize(fileSize: number) {
	if (fileSize > MAX_FILE_SIZE) {
		const values = { maxSizeMb: String(MAX_FILE_SIZE_MB) };
		throw new DefaultError(
			t("article.error.resource-too-large.desc", values),
			null,
			{
				messageTemplate: { key: "article.error.resource-too-large.desc", values },
				titleTemplate: { key: "article.error.resource-too-large.title", values: {} },
			},
			true,
		);
	}
}

export default assertMaxFileSize;
