import { AgentChatButton } from "@components/Layouts/CatalogLayout/RightNavigation/AgentChatButton";
import PageDataContext from "@core-ui/ContextServices/PageDataContext";
import useMediaQuery from "@core-ui/hooks/useMediaQuery";
import { cn } from "@core-ui/utils/cn";
import { cssMedia } from "@core-ui/utils/cssUtils";
import TranscribeButton from "@ext/ai/components/Audio/Buttons/TranscribeMenuButton";
import { useIsRevision } from "@ext/git/actions/Revisions/logic/hooks/useIsRevision";
import { ToolbarDiffToggle, type ToolbarDiffToggleProps } from "@ext/git/core/Diff/components/ToolbarDiffToggle";
import { ToolbarMarkdownModeToggle } from "@ext/git/core/Diff/components/ToolbarMarkdownModeToggle";
import { useIsDiffView } from "@ext/git/core/Diff/logic/hooks/useIsDiffView";
import t from "@ext/localization/locale/translate";
import AIGroup from "@ext/markdown/core/edit/components/Menu/Groups/AIGroup";
import { useToolbarMode } from "@ext/markdown/core/edit/logic/Toolbar/useToolbarMode";
import InlineEditPanel from "@ext/markdown/elements/article/edit/helpers/InlineEditPanel";
import type { InlineToolbarOptions } from "@ext/markdown/elements/article/edit/helpers/InlineToolbar";
import { resolveToolbarContext } from "@ext/markdown/elements/article/edit/helpers/resolveToolbarContext";
import { LinkMenuMobilePopover } from "@ext/markdown/elements/link/edit/components/LinkMenu/LinkMenuMobilePopover";
import getSelectedText from "@ext/markdown/elementsUtils/getSelectedText";
import { ToolbarToggleReview } from "@ext/review/components/Toolbar/ToolbarToggleReview";
import type { Editor } from "@tiptap/core";
import { GlassToolbar, GlassToolbarGroup, GlassToolbarSeparator } from "@ui-kit/GlassToolbar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";
import { CellSelection, isInTable } from "prosemirror-tables";
import { memo, useEffect, useState } from "react";
import AnyMenuGroup from "../Groups/Any";
import HeadersMenuGroup from "../Groups/Headers";
import ListMenuGroup from "../Groups/List";
import TextMenuGroup from "../Groups/Text";
import { MainToolbarLayout, MainToolbarScrollViewport } from "./MainToolbarLayout";

export interface ToolbarMenuProps {
	includeResources?: boolean;
	isGramaxAiEnabled?: boolean;
	isTemplate?: boolean;
	fileName?: string;
	isSmallEditor?: boolean;
	isMobile?: boolean;
	diffToggle?: ToolbarDiffToggleProps;
}

interface MainToolbarMenuProps extends ToolbarMenuProps {
	editor?: Editor;
	isDefaultMode?: boolean;
}

type ToolbarButtonsVariant = "inline" | "main";
const MainToolbarButtons = (props: MainToolbarMenuProps) => {
	const {
		editor,
		includeResources = true,
		fileName,
		isSmallEditor,
		isGramaxAiEnabled,
		isDefaultMode,
		isTemplate,
		diffToggle,
	} = props;

	return (
		<GlassToolbar
			className="min-w-0 max-w-full overflow-visible rounded-full"
			data-qa="qa-edit-menu-button"
			data-testid="editor-toolbar"
		>
			<MainToolbarScrollViewport>
				<div
					className={cn(
						"contents",
						!isDefaultMode &&
							"[&>div]:opacity-50 [&>button]:opacity-50 [&>div]:pointer-events-none [&>button]:pointer-events-none",
					)}
					data-toolbar-modes="default"
				>
					<HeadersMenuGroup editor={editor} />
					<GlassToolbarSeparator />
					<TextMenuGroup editor={editor} />
					<ListMenuGroup editor={editor} />
					<GlassToolbarSeparator />
					<AnyMenuGroup
						editor={editor}
						fileName={fileName}
						includeResources={includeResources}
						isSmallEditor={isSmallEditor}
						isTemplate={isTemplate}
					/>
					{isGramaxAiEnabled && (
						<>
							<GlassToolbarSeparator />
							<GlassToolbarGroup>
								<TranscribeButton editor={editor} />
								<AIGroup editor={editor} />
							</GlassToolbarGroup>
						</>
					)}
				</div>
				<GlassToolbarSeparator />
				<GlassToolbarGroup>
					{!isSmallEditor && <ToolbarMarkdownModeToggle />}
					<ToolbarDiffToggle {...diffToggle} />
					{!isSmallEditor && <ToolbarToggleReview />}
				</GlassToolbarGroup>
			</MainToolbarScrollViewport>
		</GlassToolbar>
	);
};

const InlineToolbarButtons = (props: MainToolbarMenuProps) => {
	const { editor } = props;

	const [options, setOptions] = useState<InlineToolbarOptions>({
		isInTable: false,
		isCellSelection: false,
	});

	useEffect(() => {
		if (!editor || editor.isDestroyed) return;

		const onSelectionUpdate = ({ editor }: { editor: Editor }) => {
			const inTable = isInTable(editor.state);
			const isCellSelection = editor.state.selection instanceof CellSelection;

			setOptions({
				isInTable: inTable,
				isCellSelection,
			});
		};

		onSelectionUpdate({ editor });
		editor.on("selectionUpdate", onSelectionUpdate);
		return () => {
			editor.off("selectionUpdate", onSelectionUpdate);
		};
	}, [editor]);

	return (
		<InlineEditPanel
			closeHandler={() => {}}
			editor={editor}
			isCellSelection={options.isCellSelection}
			isInTable={options.isInTable}
			isMobile
		/>
	);
};

const ToolbarMenu = (props: MainToolbarMenuProps) => {
	const {
		editor,
		includeResources = true,
		isGramaxAiEnabled,
		isTemplate,
		fileName,
		isSmallEditor = false,
		diffToggle,
	} = props;
	const isMobile = useMediaQuery(cssMedia.JSnarrow);
	const isDefaultMode = useToolbarMode();
	const isReadOnly = PageDataContext?.value?.conf?.isReadOnly;
	const isRevision = useIsRevision();
	const [variant, setVariant] = useState<ToolbarButtonsVariant>("main");

	useEffect(() => {
		if (!editor || editor.isDestroyed || !isMobile || isReadOnly) return;

		const onSelectionUpdate = ({ editor }: { editor: Editor }) => {
			const context = resolveToolbarContext(editor.state);
			const empty =
				(context.kind === "text" || context.kind === "container") &&
				editor.state.selection.empty &&
				!getSelectedText(editor.state).length;
			setVariant(!empty ? "inline" : "main");
		};

		onSelectionUpdate({ editor });
		editor.on("selectionUpdate", onSelectionUpdate);
		return () => {
			setVariant("main");
			editor.off("selectionUpdate", onSelectionUpdate);
		};
	}, [editor, isMobile, isReadOnly]);

	const Component = variant === "main" ? MainToolbarButtons : InlineToolbarButtons;

	const EditorContent = (
		<>
			<Component
				diffToggle={diffToggle}
				editor={editor}
				fileName={fileName}
				includeResources={includeResources}
				isDefaultMode={isDefaultMode}
				isGramaxAiEnabled={isGramaxAiEnabled}
				isMobile={isMobile}
				isSmallEditor={isSmallEditor}
				isTemplate={isTemplate}
			/>
			{isMobile && editor && <LinkMenuMobilePopover editor={editor} />}
		</>
	);

	const isDiffView = useIsDiffView();

	const content =
		(isReadOnly && !isDiffView) || isRevision ? (
			<Tooltip>
				<TooltipTrigger asChild>
					<div className={isDiffView || isRevision ? undefined : "[&>div]:pointer-events-none"}>
						{EditorContent}
					</div>
				</TooltipTrigger>
				<TooltipContent>{t("editor.at-revision")}</TooltipContent>
			</Tooltip>
		) : (
			EditorContent
		);

	if (variant === "main" && !isSmallEditor) {
		return <MainToolbarLayout agentButton={<AgentChatButton />}>{content}</MainToolbarLayout>;
	}

	return content;
};
export default memo(ToolbarMenu);
