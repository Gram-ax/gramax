import type { ResourceType } from "@ext/git/actions/Publish/logic/ExactResourceViewWithContent";
import { IMG_FILE_TYPES, KNOWN_TEXT_EXTENSIONS } from "@ext/git/actions/Publish/model/consts";
import { getDiagramTypeByExtension } from "@ext/markdown/elements/diagrams/logic/diagramDescriptors";

const resolveResourceTypeByExtension = (extension: string): ResourceType => {
	if (!extension) {
		return "text";
	}

	const lowerCase = extension.toLowerCase();

	if (IMG_FILE_TYPES.includes(lowerCase)) {
		return "image";
	}

	if (getDiagramTypeByExtension(lowerCase)) {
		return "diagram";
	}

	if (KNOWN_TEXT_EXTENSIONS.includes(lowerCase)) {
		return "text";
	}

	return "unknown";
};

export default resolveResourceTypeByExtension;
