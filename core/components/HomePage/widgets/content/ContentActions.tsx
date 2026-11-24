import ButtonStateService from "@core-ui/ContextServices/ButtonStateService/ButtonStateService";
import ResourceService from "@core-ui/ContextServices/ResourceService/ResourceService";
import { ResourceServiceContext } from "@core-ui/ContextServices/ResourceService/store/ResourceStore.provider";
import { MainToolbarScrollViewport } from "@ext/markdown/core/edit/components/Menu/Menus/MainToolbarLayout";
import { getEditorContext } from "@ext/markdown/elementsUtils/editorContext/EditorContext";
import { ContentToolbar } from "./ContentToolbar";
import { useTextBlockEditor } from "./TextBlockEditorContext";

const ContentActions = () => {
	const { editor } = useTextBlockEditor();
	const fallbackResourceService = ResourceService.value;
	const resourceService = getEditorContext(editor).resourceService ?? fallbackResourceService;
	return (
		<ResourceServiceContext.Provider value={resourceService}>
			<ButtonStateService.Provider editor={editor}>
				<MainToolbarScrollViewport>
					<ContentToolbar editor={editor} />
				</MainToolbarScrollViewport>
			</ButtonStateService.Provider>
		</ResourceServiceContext.Provider>
	);
};

export default ContentActions;
