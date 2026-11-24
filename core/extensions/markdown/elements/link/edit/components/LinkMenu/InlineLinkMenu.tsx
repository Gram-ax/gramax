import { useEscapeKeydown } from "@core-ui/hooks/useEscapeKeyDown";
import useMediaQuery from "@core-ui/hooks/useMediaQuery";
import { cssMedia } from "@core-ui/utils/cssUtils";
import {
	ARTICLE_POPOVER_PADDING,
	getArticlePopoverBoundary,
	getArticlePopoverContainer,
} from "@ext/markdown/core/edit/logic/articlePopover";
import { getScrollAreaPopoverModifiers } from "@ext/markdown/core/edit/logic/scrollAreaPopover";
import { CustomBubbleMenu } from "@ext/markdown/elements/customBubbleMenu/edit/components/CustomBubbleMenu";
import { LinkMenu, type LinkMenuMode } from "@ext/markdown/elements/link/edit/components/LinkMenu/LinkMenu";
import { useLinkMenuState } from "@ext/markdown/elements/link/edit/hooks/useLinkMenuState";
import { getMarkEndPos } from "@ext/markdown/elementsUtils/getMarkEndPos";
import { getMarkStartPos } from "@ext/markdown/elementsUtils/getMarkStartPos";
import { type Editor, posToDOMRect } from "@tiptap/react";
import type { HTMLAttributes, RefObject } from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { Instance, Placement, Props } from "tippy.js";

interface InlineLinkMenuProps {
	editor: Editor;
	fallbackPlacements?: Placement[];
	placement?: Placement;
	boundary?: "viewport" | "scrollParent" | "window" | HTMLElement;
	boundaryRef?: RefObject<HTMLElement>;
	/** Embedded editors use this menu on narrow screens as well. */
	allowMobile?: boolean;
	portalToBody?: boolean;
	constrainToScrollArea?: boolean;
	menuAttributes?: HTMLAttributes<HTMLDivElement>;
}

export const InlineLinkMenu = (props: InlineLinkMenuProps) => {
	const {
		editor,
		fallbackPlacements = ["top-start", "bottom-start"],
		placement = "bottom-start",
		boundary = "viewport",
		boundaryRef,
		allowMobile = false,
		portalToBody = false,
		constrainToScrollArea = false,
		menuAttributes,
	} = props;
	const {
		mark,
		isOpen,
		shouldShow: shouldShowLinkMenu,
		onUpdate,
		reset,
		getMark,
		handleDelete,
	} = useLinkMenuState(editor);
	const isMobile = useMediaQuery(cssMedia.JSnarrow);
	const hideForMobile = isMobile && !allowMobile;
	const [mode, setMode] = useState<LinkMenuMode>(mark?.attrs?.href ? "view" : "edit");
	const instanceRef = useRef<Instance<Props>>(null);

	const shouldShow = useCallback(() => {
		if (hideForMobile) return false;

		let show = false;
		flushSync(() => {
			show = shouldShowLinkMenu();
		});
		return show;
	}, [shouldShowLinkMenu, hideForMobile]);

	const getReferenceClientRect = useCallback(() => {
		const { from, empty } = editor.state.selection;
		if (!empty) return { top: 0, left: 0, width: 0, height: 0 } as DOMRect;

		const docSize = editor.state.doc.content.size;
		if (from + 1 > docSize) return { top: 0, left: 0, width: 0, height: 0 } as DOMRect;

		const { after: nextMarkIsLink, before: beforeMarkIsLink, current: currentMarkIsLink } = getMark(from);

		if (!currentMarkIsLink && !nextMarkIsLink && !beforeMarkIsLink) {
			return { top: 0, left: 0, width: 0, height: 0 } as DOMRect;
		}

		const sameMarkOnBothSides = nextMarkIsLink && beforeMarkIsLink && nextMarkIsLink.eq(beforeMarkIsLink);
		const findPos = sameMarkOnBothSides ? from : nextMarkIsLink ? from + 1 : from - 1;
		const startPos = getMarkStartPos(editor.state.doc, "link", findPos);
		const endPos = getMarkEndPos(editor.state.doc, "link", findPos);

		return posToDOMRect(editor.view, startPos, endPos);
	}, [editor, getMark]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: expected
	useEffect(() => {
		if (!instanceRef.current) return;
		requestAnimationFrame(() => {
			if (instanceRef.current?.popperInstance) {
				instanceRef.current.popperInstance.update();
			}
		});
	}, [mode]);

	useEscapeKeydown(reset);

	const appendTo = useCallback(() => {
		return portalToBody ? document.body : getArticlePopoverContainer(editor, boundaryRef?.current);
	}, [boundaryRef, editor, portalToBody]);
	const popoverBoundary = getArticlePopoverBoundary(editor, boundaryRef?.current, boundary);

	const getTippyOptions = useCallback(
		(): Partial<Props> => ({
			maxWidth: "unset",
			onCreate: (instance) => {
				instanceRef.current = instance;
			},
			appendTo,
			interactive: true,
			arrow: false,
			sticky: true,
			offset: [-10, 8],
			zIndex: 50,
			popperOptions: {
				modifiers: constrainToScrollArea
					? getScrollAreaPopoverModifiers(
							editor,
							getArticlePopoverBoundary(editor, boundaryRef?.current, "viewport" as const),
						)
					: [
							{
								name: "flip",
								options: {
									fallbackPlacements,
									boundary: popoverBoundary,
								},
							},
							{
								name: "preventOverflow",
								options: {
									altAxis: true,
									boundary: popoverBoundary,
									padding: ARTICLE_POPOVER_PADDING,
								},
							},
						],
			},
			duration: [220, 200],
			animation: "article-popover",
			placement,
			getReferenceClientRect,
			onHide: reset,
		}),
		[
			appendTo,
			boundaryRef,
			constrainToScrollArea,
			editor,
			fallbackPlacements,
			getReferenceClientRect,
			placement,
			popoverBoundary,
			reset,
		],
	);

	return (
		<CustomBubbleMenu
			attributes={menuAttributes}
			className="article-popover article-popover-stagger"
			editor={editor}
			pluginKey="new-link-menu"
			portal={portalToBody}
			shouldShow={shouldShow}
			tippyOptions={getTippyOptions}
		>
			{!hideForMobile && mark && isOpen && (
				<LinkMenu mark={mark} mode={mode} onDelete={handleDelete} onUpdate={onUpdate} setMode={setMode} />
			)}
		</CustomBubbleMenu>
	);
};
