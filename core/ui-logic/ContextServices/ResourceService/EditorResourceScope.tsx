import { getEditorContext } from "@ext/markdown/elementsUtils/editorContext/EditorContext";
import type { Editor } from "@tiptap/core";
import type { ReactNode } from "react";
import { ExistingResourceStoreProvider, ResourceServiceContext } from "./store/ResourceStore.provider";

/** Modals live above embedded editors and must keep the resource store of the editor that opened them. */
export const EditorResourceScope = ({ editor, children }: { editor?: Editor; children: ReactNode }) => {
	const { resourceService, resourceStore } = getEditorContext(editor);
	if (!resourceService?.isEmbedded || !resourceStore) return <>{children}</>;
	return (
		<ExistingResourceStoreProvider store={resourceStore}>
			<ResourceServiceContext.Provider value={resourceService}>{children}</ResourceServiceContext.Provider>
		</ExistingResourceStoreProvider>
	);
};
