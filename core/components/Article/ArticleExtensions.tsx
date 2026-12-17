import ButtonStateService from "@core-ui/ContextServices/ButtonStateService/ButtonStateService";
import PageDataContext from "@core-ui/ContextServices/PageDataContext";
import { isActive } from "@core-ui/hooks/useAudioRecorder";
import useMediaQuery from "@core-ui/hooks/useMediaQuery";
import { useArticlePropsStore } from "@core-ui/stores/ArticlePropsStore/ArticlePropsStore.provider";
import { useEditorStore } from "@core-ui/stores/EditorStore";
import { cn } from "@core-ui/utils/cn";
import { cssMedia } from "@core-ui/utils/cssUtils";
import AudioRecorderService from "@ext/ai/components/Audio/AudioRecorderService";
import { ArticleAudioToolbar } from "@ext/ai/components/Audio/Toolbar";
import { useLegacyAiAvailable } from "@ext/ai/components/useLegacyAiAvailable";
import { useIsRevision } from "@ext/git/actions/Revisions/logic/hooks/useIsRevision";
import { ArticleDiffNavigation } from "@ext/git/core/Diff/components/DiffNavigationPanel";
import { useIsDiffView } from "@ext/git/core/Diff/logic/hooks/useIsDiffView";
import ToolbarMenu from "@ext/markdown/core/edit/components/Menu/Menus/Toolbar";
import ToolbarWrapper from "@ext/markdown/core/edit/components/Menu/ToolbarWrapper";
import { useArticleToolbarOffset } from "@ext/markdown/core/edit/logic/Toolbar/useArticleToolbarOffset";
import { useToolbarViewport } from "@ext/markdown/core/edit/logic/Toolbar/useToolbarViewport";
import { useIsWorkspaceTemplate } from "@ext/workspaceTools/components"; // workspace-tools seam
import { useRef, useState } from "react";
import { VIEWPORT_PADDING } from "../../ui-kit/lib/floating";

export const ARTICLE_TOOLBAR_POSITION_CLASS =
	"sticky inset-x-0 flex justify-center z-[var(--z-index-toolbar)] pointer-events-none px-2.5 md:px-0";
export const ARTICLE_TOOLBAR_MENU_CLASS = "flex justify-center rounded-lg";

const ArticleToolbar = () => {
	const editor = useEditorStore((s) => s.editor);
	const editableEditor = editor?.isEditable ? editor : null;
	const isGramaxAiEnabled = useLegacyAiAvailable();
	const isTemplate = useIsWorkspaceTemplate();

	const { recorderState } = AudioRecorderService.value;

	return (
		<div className="w-full" data-toolbar="bottom">
			{isActive(recorderState) && <ArticleAudioToolbar editor={editableEditor} />}
			<div className={ARTICLE_TOOLBAR_MENU_CLASS}>
				<ButtonStateService.Provider editor={editableEditor}>
					<ToolbarMenu
						editor={editableEditor}
						isGramaxAiEnabled={isGramaxAiEnabled}
						isTemplate={isTemplate}
					/>
				</ButtonStateService.Provider>
			</div>
		</div>
	);
};

interface ArticleExtensionsProps {
	/** The page came in read mode, as for an item nobody can edit: there is no editor for the toolbar. */
	isReadMode?: boolean;
}

const ArticleExtensions = ({ isReadMode }: ArticleExtensionsProps) => {
	const isMobile = useMediaQuery(cssMedia.JSnarrow);
	const toolbarRef = useToolbarViewport();
	const containerRef = useRef<HTMLDivElement>(null);
	const [toolbarPosition, setToolbarPosition] = useState<HTMLDivElement>(null);
	useArticleToolbarOffset(toolbarPosition, VIEWPORT_PADDING);
	const articleErrorCode = useArticlePropsStore((state) => state.data?.errorCode);
	const isReadOnly = PageDataContext.value.conf.isReadOnly || isReadMode;
	const isDiffView = useIsDiffView();
	const isRevision = useIsRevision();
	const isSmallEditor = useEditorStore((s) => s.isSmallEditor);

	if (articleErrorCode || (isReadOnly && !isDiffView && !isRevision) || isSmallEditor) return null;
	return (
		<>
			{isMobile && <div className="h-[var(--keyboard-height, 0px)]" />}
			<div
				className={ARTICLE_TOOLBAR_POSITION_CLASS}
				ref={setToolbarPosition}
				style={{ bottom: VIEWPORT_PADDING }}
			>
				<ToolbarWrapper
					className="transition-all duration-500 sm:[&>div]:rounded-lg max-w-full w-full md:w-auto"
					ref={toolbarRef}
				>
					<div
						className={cn(
							"flex flex-col items-center gap-1 print:hidden",
							isMobile && "overflow-visible block gap-0 pb-0",
						)}
						ref={containerRef}
					>
						<ArticleDiffNavigation />
						<ArticleToolbar />
					</div>
				</ToolbarWrapper>
			</div>
		</>
	);
};

export default ArticleExtensions;
