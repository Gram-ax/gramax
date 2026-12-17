import ArticleRefService from "@core-ui/ContextServices/ArticleRef";
import ButtonStateService from "@core-ui/ContextServices/ButtonStateService/ButtonStateService";
import {
	ExistingResourceStoreProvider,
	ResourceServiceContext,
} from "@core-ui/ContextServices/ResourceService/store/ResourceStore.provider";
import { cn } from "@core-ui/utils/cn";
import {
	subscribeToInlineToolbarChanges,
	useShouldShowInlineToolbar,
} from "@ext/markdown/core/edit/logic/hooks/useShouldShowInlineToolbar";
import { InlineToolbar } from "@ext/markdown/elements/article/edit/helpers/InlineToolbar";
import { InlineLinkMenu } from "@ext/markdown/elements/link/edit/components/LinkMenu/InlineLinkMenu";
import type { ContentWidgetLayoutItem, ContentWidgetProps } from "@ext/workspace/WorkspaceConfig";
import { type Editor, EditorContent, EditorContext } from "@tiptap/react";
import { columnResizingPluginKey } from "prosemirror-tables";
import type { SyntheticEvent } from "react";
import { useHomepageLayoutStore } from "../../store/homepageLayoutStore";
import { stopDragStart, type WidgetEdit, widgetPopoverProps } from "../widgetEdit";
import { CONTENT_FILE_NAME } from "./contentFile";
import { useContentWidgetEditor } from "./useContentWidgetEditor";
import { useTextBlockResources } from "./useTextBlockResources";

const EDITOR_CONTROLS = ".column-resize-handle, button, input, textarea, select, [role=slider]";
const NO_FILE_BUTTONS = { inlineGroup: { file: false } };
// ProseMirror.css is unlayered, so lifting its `.focus-pointer-events` block from `@layer utilities` requires `!important`.
const READ_MODE_EMBEDDED_POINTER_EVENTS = "[&_.ProseMirror_.focus-pointer-events]:!pointer-events-auto";

// PointerSensor starts before the table's mousedown resize handler.
const isResizingTableColumn = (editor: Editor | null, target: Element) => {
	if (!editor || editor.isDestroyed || !editor.view.dom.contains(target)) return false;
	return (columnResizingPluginKey.getState(editor.state)?.activeHandle ?? -1) > -1;
};

const stopDragStartFromControls = (editor: Editor | null) => (event: SyntheticEvent) => {
	const target = event.target;
	if (!(target instanceof Element)) return;
	if (target.closest(EDITOR_CONTROLS) || isResizingTableColumn(editor, target)) event.stopPropagation();
};

type Props = { widget: ContentWidgetLayoutItem; edit?: WidgetEdit<ContentWidgetProps> };
const EditorBody = ({ widget, edit, allowResources }: Props & { allowResources: boolean }) => {
	const { editor, articleRef, containerRef } = useContentWidgetEditor({ widget, edit, allowResources });
	const shouldShow = useShouldShowInlineToolbar();
	const isEditMode = useHomepageLayoutStore((state) => state.editScope !== null) || Boolean(edit);
	return (
		<div
			className="article article-content-wrapper flex min-h-0 min-w-0 flex-1 flex-col"
			onKeyDown={edit ? stopDragStart : undefined}
			onPointerDown={edit ? stopDragStartFromControls(editor) : undefined}
			ref={containerRef}
		>
			<ButtonStateService.Provider editor={editor}>
				<EditorContext.Provider value={{ editor }}>
					{edit && (
						<>
							<InlineToolbar
								boundaryRef={containerRef}
								buttons={allowResources ? undefined : NO_FILE_BUTTONS}
								constrainToScrollArea
								editor={editor}
								pluginKey={`${CONTENT_FILE_NAME}-${widget.id}`}
								portalToBody
								refreshOn={subscribeToInlineToolbarChanges}
								shouldShow={shouldShow}
							/>
							<InlineLinkMenu
								allowMobile
								constrainToScrollArea
								editor={editor}
								menuAttributes={{ ...widgetPopoverProps, role: "dialog" }}
								portalToBody
							/>
						</>
					)}
					<div
						className="flex min-h-0 min-w-0 flex-1 flex-col"
						ref={(node) => {
							if (articleRef) articleRef.current = node;
						}}
					>
						<div className="flex min-h-0 min-w-0 flex-1 flex-col">
							<EditorContent
								className={cn(
									"article-body prose-compact min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto text-[0.85rem]",
									!isEditMode && READ_MODE_EMBEDDED_POINTER_EVENTS,
								)}
								data-iseditable={Boolean(edit?.selected)}
								editor={editor}
							/>
						</div>
					</div>
				</EditorContext.Provider>
			</ButtonStateService.Provider>
		</div>
	);
};
const WidgetContentEditor = (props: Props) => {
	const { service, store, allowResources } = useTextBlockResources(
		props.widget.id,
		props.widget.props.resources,
		props.edit ? (resources) => props.edit.update({ resources }) : undefined,
	);
	return (
		<ArticleRefService.Provider>
			<ExistingResourceStoreProvider store={store}>
				<ResourceServiceContext.Provider value={service}>
					{/* Node views retain their controls when only editor.setEditable changes. */}
					<EditorBody
						{...props}
						allowResources={allowResources}
						key={`${Boolean(props.edit)}:${allowResources}`}
					/>
				</ResourceServiceContext.Provider>
			</ExistingResourceStoreProvider>
		</ArticleRefService.Provider>
	);
};
export default WidgetContentEditor;
