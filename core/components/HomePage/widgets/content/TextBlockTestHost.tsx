import type PageDataContext from "@core/Context/PageDataContext";
import ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import ButtonStateService from "@core-ui/ContextServices/ButtonStateService/ButtonStateService";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import { ApiUrlCreatorStoreProvider } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { GlassToolbar } from "@ui-kit/GlassToolbar";
import { TooltipProvider } from "@ui-kit/Tooltip";
import type { ReactNode } from "react";
import { ContentToolbar } from "./ContentToolbar";
import { TextBlockEditorProvider, useTextBlockEditor } from "./TextBlockEditorContext";

const pageContext = {
	conf: { ai: { enabled: false }, enterprise: {}, services: {}, portalAi: { enabled: false } },
	settings: { services: {} },
	language: {},
	workspace: { workspaces: [] },
} as unknown as PageDataContext;
const api = new ApiUrlCreator("", "", "");
const Toolbar = () => {
	const { editor } = useTextBlockEditor();
	return editor ? (
		<ButtonStateService.Provider editor={editor}>
			<GlassToolbar>
				<ContentToolbar editor={editor} />
			</GlassToolbar>
		</ButtonStateService.Provider>
	) : null;
};
export const TextBlockTestHost = ({ children, withToolbar = true }: { children: ReactNode; withToolbar?: boolean }) => (
	<PageDataContextService.Provider value={pageContext}>
		<ApiUrlCreatorStoreProvider value={api}>
			<TooltipProvider>
				<TextBlockEditorProvider>
					{children}
					{withToolbar && <Toolbar />}
				</TextBlockEditorProvider>
			</TooltipProvider>
		</ApiUrlCreatorStoreProvider>
	</PageDataContextService.Provider>
);
