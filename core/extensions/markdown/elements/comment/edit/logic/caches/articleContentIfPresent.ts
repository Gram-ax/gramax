import { isNotFound } from "@core/FileProvider/DiskFileProvider/DFPIOError";
import type { Article } from "@core/FileStructue/Article/Article";

const articleContentIfPresent = async (article: Article): Promise<string | null> => {
	try {
		return await article.getContent();
	} catch (error) {
		if (!isNotFound(error)) throw error;
		return null;
	}
};

export default articleContentIfPresent;
