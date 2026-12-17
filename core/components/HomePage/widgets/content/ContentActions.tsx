import ButtonStateService from "@core-ui/ContextServices/ButtonStateService/ButtonStateService";
import ResourceService from "@core-ui/ContextServices/ResourceService/ResourceService";
import { ResourceServiceContext } from "@core-ui/ContextServices/ResourceService/store/ResourceStore.provider";
import WorkspaceService from "@core-ui/ContextServices/Workspace";
import { MainToolbarScrollViewport } from "@ext/markdown/core/edit/components/Menu/Menus/MainToolbarLayout";
import { getEditorContext } from "@ext/markdown/elementsUtils/editorContext/EditorContext";
import { canUseWidgetResources } from "@ext/workspace/layout/canUseWidgetResources";
import { ContentToolbar } from "./ContentToolbar";
import { useTextBlockEditor } from "./TextBlockEditorContext";

const ContentActions = () => {
	const { editor } = useTextBlockEditor();
	const allowResources = canUseWidgetResources(WorkspaceService.current());
	const fallbackResourceService = ResourceService.value;
	const resourceService = getEditorContext(editor).resourceService ?? fallbackResourceService;
	return (
		<ResourceServiceContext.Provider value={resourceService}>
			<ButtonStateService.Provider editor={editor}>
				<MainToolbarScrollViewport>
					<ContentToolbar editor={editor} includeResources={allowResources} />
				</MainToolbarScrollViewport>
			</ButtonStateService.Provider>
		</ResourceServiceContext.Provider>
	);
};

export default ContentActions;
