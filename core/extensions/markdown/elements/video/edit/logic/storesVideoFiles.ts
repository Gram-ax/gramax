import type { ResourceServiceType } from "@core-ui/ContextServices/ResourceService/ResourceService";
import { getEditorContext } from "@ext/markdown/elementsUtils/editorContext/EditorContext";
import type { Editor } from "@tiptap/core";

// A file goes next to a catalog article or into a provider's item (a fragment); an inbox note is neither.
const storesVideoFiles = (editor: Editor, resourceService: Pick<ResourceServiceType, "id">): boolean =>
	!!resourceService.id || !!getEditorContext(editor).articleProps;

export default storesVideoFiles;
