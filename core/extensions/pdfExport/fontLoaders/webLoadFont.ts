import { getConfig } from "@app/config/AppConfig";
import { logError } from "@ext/loggers/opentelemetry";

export const webLoadFont = async (fontPath: string): Promise<ArrayBuffer> => {
	try {
		const basePath = getConfig().paths.base.value;
		const finalBasePath = basePath.endsWith("/") ? basePath.slice(0, -1) : basePath;
		const response = await fetch(`${finalBasePath}/fonts/${fontPath}`);
		return await response.arrayBuffer();
	} catch (error) {
		logError("pdf-font-load-failed", error, { fontPath });
	}
};
