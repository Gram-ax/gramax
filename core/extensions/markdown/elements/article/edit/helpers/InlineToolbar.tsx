import { ARTICLE_CONTENT_WRAPPER_WIDTH_ATTRIBUTE } from "@components/Layouts/CatalogLayout/ArticleLayout/consts";
import { useArticleWidthStyle } from "@components/Layouts/CatalogLayout/ArticleLayout/useArticleDimensions";
import {
	ARTICLE_POPOVER_PADDING,
	getArticlePopoverBoundary,
	getArticlePopoverContainer,
} from "@ext/markdown/core/edit/logic/articlePopover";
import { getScrollAreaPopoverModifiers } from "@ext/markdown/core/edit/logic/scrollAreaPopover";
import InlineEditPanel, {
	type InlineToolbarButtons,
} from "@ext/markdown/elements/article/edit/helpers/InlineEditPanel";
import { updatePlacement } from "@ext/markdown/elements/article/edit/logic/resolveInlineToolbarPlacement";
import { CustomBubbleMenu } from "@ext/markdown/elements/customBubbleMenu/edit/components/CustomBubbleMenu";
import type { Editor } from "@tiptap/react";
import { CellSelection, isInTable } from "prosemirror-tables";
import { memo, type RefObject, useCallback, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { Instance, Props } from "tippy.js";
import { getToolbarReferenceRect } from "./getToolbarReferenceRect";
import { resolveToolbarContext, type ToolbarContext } from "./resolveToolbarContext";

const INLINE_TOOLBAR_Z_INDEX = 49;

interface InlineToolbarProps {
	editor: Editor;
	shouldShow: (props: { editor: Editor }) => boolean;
	pluginKey?: string;
	buttons?: InlineToolbarButtons;
	boundaryRef?: RefObject<HTMLElement>;
	portalToBody?: boolean;
	constrainToScrollArea?: boolean;
	refreshOn?: (editor: Editor, refresh: (force?: boolean) => void) => () => void;
}

export interface InlineToolbarOptions {
	isInTable: boolean;
	isCellSelection: boolean;
}

const useRepositionOnResize = (tippyInstanceRef: RefObject<Instance<Props>>) => {
	const observerRef = useRef<ResizeObserver>(null);

	return useCallback(
		(node: HTMLDivElement | null) => {
			observerRef.current?.disconnect();
			observerRef.current = null;
			if (!node) return;
			// Popper repositions only on scroll and window resize, not when buttons appear inside the toolbar.
			observerRef.current = new ResizeObserver(() => tippyInstanceRef.current?.popperInstance?.update());
			observerRef.current.observe(node);
		},
		[tippyInstanceRef],
	);
};

export const InlineToolbar = memo((props: InlineToolbarProps) => {
	const {
		editor,
		pluginKey,
		buttons,
		shouldShow,
		boundaryRef,
		refreshOn,
		portalToBody = false,
		constrainToScrollArea = false,
	} = props;
	const articleWidthStyle = useArticleWidthStyle();
	const [options, setOptions] = useState<(InlineToolbarOptions & { toolbarContext: ToolbarContext }) | null>(null);
	const tippyInstanceRef = useRef<Instance<Props>>(null);
	const toolbarRef = useRepositionOnResize(tippyInstanceRef);

	const onShow = useCallback(
		(instance: Instance<Props>) => {
			tippyInstanceRef.current = instance;
			if (editor && !editor.isDestroyed) updatePlacement(instance, resolveToolbarContext(editor.state));
			requestAnimationFrame(() => {
				if (instance?.popperInstance) {
					instance.popperInstance.update();
				}
			});
		},
		[editor],
	);

	const closeHandler = useCallback(() => {
		if (tippyInstanceRef.current) {
			tippyInstanceRef.current.hide();
		}
	}, []);

	// The toolbar gives the focus back to the text it worked on, unless the author went on into a field of the article,
	// such as a scenario answer or a caption: that field keeps it.
	const onHide = useCallback(
		(instance: Instance<Props>) => {
			tippyInstanceRef.current = null;
			if (!editor || editor.isDestroyed) return;
			const active = document.activeElement;
			const inField =
				(active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) &&
				!instance?.popper.contains(active);
			if (resolveToolbarContext(editor.state).kind === "text" && !inField) editor.commands.focus();
		},
		[editor],
	);

	const onHidden = useCallback(() => {
		setOptions(null);
	}, []);

	const handleShouldShow = useCallback(
		(props: Parameters<typeof shouldShow>[0]) => {
			if (!props.editor || props.editor.isDestroyed) return false;
			const show = shouldShow(props);
			if (!show) return false;
			const toolbarContext = resolveToolbarContext(props.editor.state);

			flushSync(() => {
				setOptions({
					isInTable: isInTable(props.editor.state),
					isCellSelection: props.editor.state.selection instanceof CellSelection,
					toolbarContext,
				});
			});
			updatePlacement(tippyInstanceRef.current, toolbarContext);
			return true;
		},
		[shouldShow],
	);

	const subscribeToChanges = useMemo(
		() => (refreshOn ? (refresh: (force?: boolean) => void) => refreshOn(editor, refresh) : undefined),
		[editor, refreshOn],
	);

	const appendTo = useCallback(() => {
		return portalToBody ? document.body : getArticlePopoverContainer(editor, boundaryRef?.current);
	}, [boundaryRef, editor, portalToBody]);

	const getTippyOptions = useCallback((): Partial<Props> => {
		const boundary = getArticlePopoverBoundary(editor, boundaryRef?.current, "viewport" as const);

		return {
			maxWidth: "unset",
			getReferenceClientRect: () => getToolbarReferenceRect(editor),
			appendTo,
			interactive: true,
			arrow: false,
			sticky: true,
			offset: [0, 8],
			zIndex: INLINE_TOOLBAR_Z_INDEX,
			placement: "top-start",
			duration: [220, 200],
			animation: "article-popover",
			// In the body every scroll of the page moves the toolbar, and an animated move trails behind the text.
			moveTransition: portalToBody ? "" : "transform 0.150s ease-in-out",
			onShow,
			onHide,
			onHidden,
			popperOptions: {
				modifiers: constrainToScrollArea
					? getScrollAreaPopoverModifiers(editor, boundary)
					: [{ name: "preventOverflow", options: { boundary, padding: ARTICLE_POPOVER_PADDING } }],
			},
		};
	}, [appendTo, boundaryRef, constrainToScrollArea, editor, onHide, onHidden, onShow, portalToBody]);

	return (
		<CustomBubbleMenu
			editor={editor}
			pluginKey={pluginKey || "inline-toolbar"}
			portal={portalToBody}
			refreshOn={subscribeToChanges}
			shouldShow={handleShouldShow}
			tippyOptions={getTippyOptions}
		>
			<div
				className="article-popover article-popover-stagger rounded-lg sm:[&>div]:rounded-full"
				ref={toolbarRef}
				style={{
					...articleWidthStyle,
					maxWidth: `var(${ARTICLE_CONTENT_WRAPPER_WIDTH_ATTRIBUTE})`,
				}}
			>
				{options && (
					<InlineEditPanel
						buttons={buttons}
						className="shadow-glass-xl bg-alpha-20"
						closeHandler={closeHandler}
						editor={editor}
						{...options}
					/>
				)}
			</div>
		</CustomBubbleMenu>
	);
});
