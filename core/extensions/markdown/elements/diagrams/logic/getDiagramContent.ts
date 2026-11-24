import Path from "@core/FileProvider/Path/Path";
import type ResourceManager from "@core/Resource/ResourceManager";
import { ResourceEmptyError, ResourceNotFoundError } from "@core-ui/ContextServices/ResourceService/errors";
import t from "@ext/localization/locale/translate";
import { ExpectedDiagramError } from "./diagramErrors";

const getDiagramContent = async (
	attrs: { content?: string; src?: string },
	resourceManager: Pick<ResourceManager, "getContent">,
): Promise<string> => {
	if (attrs.content != null) return attrs.content;
	if (!attrs.src) throw new ExpectedDiagramError(t("diagram.error.cannot-get-data"));
	const buffer = await resourceManager.getContent(new Path(attrs.src));
	if (!buffer) throw new ResourceNotFoundError(attrs.src);
	if (!buffer.byteLength) throw new ResourceEmptyError(attrs.src);
	return buffer.toString();
};

export default getDiagramContent;
