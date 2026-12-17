import IsMobileService from "@core-ui/ContextServices/isMobileService";
import { cn } from "@core-ui/utils/cn";
import EditMenu from "@ext/item/EditMenu";
import t from "@ext/localization/locale/translate";
import { useIsInSelection } from "@ext/navigation/catalog/SidebarNavigation/hooks/useDeleteSelection";
import { useLazyAnimatedPresence } from "@ext/navigation/catalog/SidebarNavigation/hooks/useLazyAnimatedPresence";
import { useParentNavigationControl } from "@ext/navigation/catalog/SidebarNavigation/hooks/useParentNavigationControl";
import {
	hasItemMenu,
	useNavigationTreeStore,
} from "@ext/navigation/catalog/SidebarNavigation/store/navigationTreeStore";
import type { ItemLink } from "@ext/navigation/NavigationLinks";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@ui-kit/Dropdown";
import { Icon } from "@ui-kit/Icon";
import { ComponentVariantProvider } from "@ui-kit/Providers";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";
import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";
import { SelectionDeleteMenuItem } from "./SelectionDelete";

const ACTIONS_EXIT_FALLBACK_MS = 250;
// Width of `size-5` buttons joined by `gap-1`, by button count.
const ACTIONS_WIDTH_PX = [0, 20, 44];

interface NavigationTreeItemActionsProps {
	itemLink?: ItemLink;
	/** A row of the selectable tree: while it is one of two or more selected rows, its actions act on all of them. */
	actsOnSelection?: boolean;
	onAddChild?: () => void;
	/** The row has an `order-2` expand chevron that the buttons must not push from under the cursor (GitHub #924). */
	keepChevronInPlace?: boolean;
}

/** The buttons open over the title before the chevron when the room after the chevron is too narrow for them. */
const isTooNarrowAfterChevron = (row: HTMLElement, actionsWidth: number): boolean => {
	const chevron = row.querySelector("[data-collapsible-trigger]");
	if (!chevron) return false;
	const style = getComputedStyle(row);
	const contentRight =
		row.getBoundingClientRect().right - parseFloat(style.paddingRight) - parseFloat(style.borderRightWidth);
	const roomAfterChevron = contentRight - chevron.getBoundingClientRect().right;
	const gap = parseFloat(style.columnGap) || 0;
	return roomAfterChevron < actionsWidth + gap;
};

/** Measured in the row as it stands before the buttons mount; later openings during the exit animation reuse it. */
const useOpensBeforeChevron = (
	markerRef: RefObject<HTMLElement | null>,
	isMounting: boolean,
	isEnabled: boolean,
	actionsWidth: number,
) => {
	const [opensBeforeChevron, setOpensBeforeChevron] = useState(false);

	useLayoutEffect(() => {
		if (!isMounting) return;
		const row = markerRef.current?.parentElement;
		setOpensBeforeChevron(isEnabled && row ? isTooNarrowAfterChevron(row, actionsWidth) : false);
	}, [markerRef, isMounting, isEnabled, actionsWidth]);

	return opensBeforeChevron;
};

export const NavigationTreeItemActions = (props: NavigationTreeItemActionsProps) => {
	const isMobile = IsMobileService.value;
	if (isMobile) return <span aria-hidden className="hidden" />;
	return <DesktopNavigationTreeItemActions {...props} />;
};

const DesktopNavigationTreeItemActions = ({
	itemLink,
	actsOnSelection,
	onAddChild,
	keepChevronInPlace,
}: NavigationTreeItemActionsProps) => {
	const hasMenu = useNavigationTreeStore((state) => !itemLink || hasItemMenu(state, itemLink.ref.path));
	const actionsWidth = ACTIONS_WIDTH_PX[Number(Boolean(onAddChild)) + Number(hasMenu)];
	const isInSelection = useIsInSelection(actsOnSelection ? itemLink : undefined);
	const [currentItemLink, setCurrentItemLink] = useState<ItemLink>(itemLink);
	useEffect(() => setCurrentItemLink(itemLink), [itemLink]);
	const [isActionsOpen, setIsActionsOpen] = useState(false);
	const markerRef = useRef<HTMLSpanElement>(null);
	const isDndActive = useNavigationTreeStore((state) => state.draggedIds.length > 0);
	const toggleExpanded = useNavigationTreeStore((state) => state.toggleExpanded);
	const isParentActive = useParentNavigationControl(markerRef, isActionsOpen);
	const shouldShowActions = (itemLink?.isCurrentLink || isParentActive) && (!isDndActive || isActionsOpen);
	const {
		isPresent: areActionsMounted,
		isVisible: areActionsVisible,
		onTransitionEnd: handleActionsTransitionEnd,
	} = useLazyAnimatedPresence({
		closeImmediately: isDndActive && !isActionsOpen,
		exitFallbackMs: ACTIONS_EXIT_FALLBACK_MS,
		isOpen: shouldShowActions,
	});

	// The current article keeps its buttons open in the row's flow; elsewhere they lay over the row on hover,
	// so the title and the chevron do not move under the cursor (GitHub #924). The overlay fades in over 1.5rem, so
	// the title fades out right at the first button.
	const isOverlay = !itemLink?.isCurrentLink;
	const opensBeforeChevron = useOpensBeforeChevron(
		markerRef,
		shouldShowActions && !areActionsMounted,
		Boolean(keepChevronInPlace && isOverlay),
		actionsWidth,
	);

	if (!areActionsMounted) return <span aria-hidden className="hidden" ref={markerRef} />;

	const moreButton = (
		<button
			aria-label={t("article.actions.title")}
			className="hover:bg-sidebar-accent group/actions m-0 flex size-5 appearance-none items-center justify-center rounded border-0 bg-transparent p-0 text-left text-muted-foreground"
			data-testid="article-actions"
			type="button"
		>
			<Icon className="group-hover/actions:text-primary-fg" icon="more-horizontal" />
		</button>
	);

	const moreButtonTooltipTrigger = <TooltipTrigger asChild>{moreButton}</TooltipTrigger>;

	// Keep the dropdown trigger outside the tooltip trigger so the dropdown owns Radix's shared `data-state`.
	const moreButtonWithTooltip = (
		<Tooltip>
			{itemLink ? (
				<DropdownMenuTrigger asChild>{moreButtonTooltipTrigger}</DropdownMenuTrigger>
			) : (
				moreButtonTooltipTrigger
			)}
			<TooltipContent>{t("article.actions.title")}</TooltipContent>
		</Tooltip>
	);

	const actions = (
		<span
			className={cn(
				"right-extensions pointer-events-none shrink-0 overflow-hidden [&_button]:pointer-events-auto",
				isOverlay
					? "absolute top-1/2 right-0 grid max-w-20 -translate-y-1/2 bg-inherit [mask-image:linear-gradient(to_right,transparent,black_1.5rem)]"
					: "text-fade-none order-3 ml-auto flex max-w-12",
				"sm:duration-150 sm:transition-[max-width] sm:[transition-timing-function:cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none",
				areActionsVisible ? (isOverlay ? "sm:max-w-20" : "sm:max-w-12") : "sm:max-w-0",
				areActionsVisible ? "sm:delay-0" : "sm:delay-75",
			)}
			data-state={areActionsVisible ? "open" : "closed"}
			data-testid="navigation-tree-actions"
			onTransitionEnd={handleActionsTransitionEnd}
			ref={isOverlay ? undefined : markerRef}
		>
			{isOverlay && <NavigationRowBackdrop />}
			<span
				className={cn(
					"flex translate-x-0 items-center gap-1 opacity-100",
					isOverlay && "pl-6 [grid-area:1/1]",
					"sm:transition-[translate,opacity] motion-reduce:transition-none",
					areActionsVisible
						? "sm:translate-x-0 sm:opacity-100 sm:delay-50 sm:duration-150 sm:[transition-timing-function:cubic-bezier(0.23,1,0.32,1)]"
						: "sm:translate-x-2 sm:opacity-0 sm:delay-0 sm:duration-100 sm:ease-out",
				)}
				data-testid="navigation-tree-actions-motion"
			>
				{onAddChild && (
					<Tooltip>
						<TooltipTrigger asChild>
							<button
								aria-label={t("article.add-child")}
								className="hover:bg-sidebar-accent group/add m-0 flex size-5 appearance-none items-center justify-center rounded border-0 bg-transparent p-0 text-left text-muted-foreground"
								data-testid="create-article"
								onClick={onAddChild}
								type="button"
							>
								<Icon className="group-hover/add:text-primary-fg" icon="plus" />
							</button>
						</TooltipTrigger>
						<TooltipContent>{t("article.add-child")}</TooltipContent>
					</Tooltip>
				)}
				{!hasMenu ? null : itemLink ? (
					<DropdownMenu modal={false} onOpenChange={setIsActionsOpen} open={isActionsOpen}>
						{moreButtonWithTooltip}
						<DropdownMenuContent align="start" onClick={(e) => e.stopPropagation()} side="right">
							{isInSelection ? (
								// A row of a selection acts on all of it, so its menu holds only what applies to all.
								<SelectionDeleteMenuItem />
							) : (
								<EditMenu
									itemLink={currentItemLink}
									onExpandedChange={toggleExpanded}
									setItemLink={setCurrentItemLink}
								/>
							)}
						</DropdownMenuContent>
					</DropdownMenu>
				) : (
					moreButtonWithTooltip
				)}
			</span>
		</span>
	);

	return (
		<ComponentVariantProvider variant="glass">
			{isOverlay ? (
				// A zero-width flex item: `-ml-2` cancels the row's `gap-2` it adds, so mounting it shifts nothing.
				// `!overflow-visible` and `text-fade-none` undo the row's `[&>span:last-child]:truncate`: its overflow
				// and its fade mask would each clip the buttons away.
				<span
					className={cn(
						"text-fade-none relative -ml-2 bg-inherit !overflow-visible",
						opensBeforeChevron ? "order-1 w-0 shrink-0" : "order-3 min-w-0 flex-1",
					)}
					ref={markerRef}
				>
					{actions}
				</span>
			) : (
				actions
			)}
		</ComponentVariantProvider>
	);
};

/** The row's own background over the sidebar's: the buttons cover the title even when the row has none of its own. */
const NavigationRowBackdrop = () => (
	<>
		<span aria-hidden className="bg-sidebar-bg [grid-area:1/1]" />
		<span aria-hidden className="bg-inherit [grid-area:1/1]" />
	</>
);
