import { cn } from "@core-ui/utils/cn";
import t from "@ext/localization/locale/translate";
import { IconButton } from "@ui-kit/Button";
import { Icon } from "@ui-kit/Icon";
import { SidebarContent, SidebarGroup, SidebarGroupContent, SidebarHeader } from "@ui-kit/Sidebar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";
import { type FocusEvent, type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import type { SettingsWindowSidebarState } from "./useSettingsWindowSidebar";

// The kit paints these plates in solid colors, which nearly vanish on a translucent panel.
const TRANSLUCENT_MENU_PLATES =
	"[&_[data-sidebar=menu-button]]:bg-transparent [&_[data-sidebar=menu-button]:hover]:bg-black/5 dark:[&_[data-sidebar=menu-button]:hover]:bg-white/10 [&_[data-sidebar=menu-button][data-active=true]]:bg-black/10 dark:[&_[data-sidebar=menu-button][data-active=true]]:bg-white/15 [&_[data-sidebar=menu-sub-button]]:bg-transparent [&_[data-sidebar=menu-sub-button]]:no-underline [&_[data-sidebar=menu-sub-button]:hover]:no-underline [&_[data-sidebar=menu-sub-button]:hover]:bg-black/5 dark:[&_[data-sidebar=menu-sub-button]:hover]:bg-white/10 [&_[data-sidebar=menu-sub-button][data-active=true]]:bg-black/10 dark:[&_[data-sidebar=menu-sub-button][data-active=true]]:bg-white/15";

// The kit styles sub-items apart from items: other size and ink, no bolder active one. In one list they read the same.
const SUB_ITEMS_LIKE_ITEMS = cn(
	"[&_[data-sidebar=menu-sub-button]]:text-sm [&_[data-sidebar=menu-sub-button]]:font-light [&_[data-sidebar=menu-sub-button]]:text-secondary-fg [&_[data-sidebar=menu-sub-button]>svg]:!text-secondary-fg",
	"[&_[data-sidebar=menu-sub-button][data-active=true]]:font-medium [&_[data-sidebar=menu-sub-button][data-active=true]]:text-primary-accent [&_[data-sidebar=menu-sub-button][data-active=true]>svg]:!text-primary-accent",
);

const RAIL_GROUP_LABELS = cn(
	"[&_[data-sidebar=group-label]]:relative [&_[data-sidebar=group-label]]:!mt-0 [&_[data-sidebar=group-label]]:whitespace-nowrap [&_[data-sidebar=group-label]]:transition-[margin,opacity,color]",
	"[&_[data-sidebar=group-label]]:before:absolute [&_[data-sidebar=group-label]]:before:left-1.5 [&_[data-sidebar=group-label]]:before:top-1/2 [&_[data-sidebar=group-label]]:before:h-px [&_[data-sidebar=group-label]]:before:w-5 [&_[data-sidebar=group-label]]:before:bg-secondary-border [&_[data-sidebar=group-label]]:before:opacity-0 [&_[data-sidebar=group-label]]:before:transition-opacity [&_[data-sidebar=group-label]]:before:content-['']",
	"[&_[data-sidebar=menu-sub]]:transition-[margin,padding]",
	"[&_[data-sidebar=menu-button]>span]:!text-clip [&_[data-sidebar=menu-sub-button]>span]:!text-clip",
	"[&_[data-sidebar=menu-button]>span]:transition-opacity [&_[data-sidebar=menu-sub-button]>span]:transition-opacity",
);

const RAIL_COLLAPSED =
	"[&_[data-sidebar=group-label]]:!opacity-100 [&_[data-sidebar=group-label]]:text-transparent [&_[data-sidebar=group-label]]:before:opacity-100 [&_[data-sidebar=menu-button]>span]:opacity-0 [&_[data-sidebar=menu-sub-button]>span]:opacity-0 [&_[data-sidebar=menu-sub]]:!ml-0 [&_[data-sidebar=menu-sub]]:!flex [&_[data-sidebar=menu-sub]]:!border-0 [&_[data-sidebar=menu-sub]]:!pl-0";

const PHONE_LIST_WITHOUT_ACTIVE = cn(
	"[&_[data-sidebar=menu-button][data-active=true]]:!bg-transparent [&_[data-sidebar=menu-button][data-active=true]]:!font-normal",
	"[&_[data-sidebar=menu-button][data-active=true]]:!text-secondary-fg [&_[data-active=true]>svg]:!text-muted",
	"[&_[data-sidebar=menu-sub-button][data-active=true]]:!bg-transparent [&_[data-sidebar=menu-sub-button][data-active=true]]:!font-normal",
);

const PEEK_DELAY_MS = 150;
const RAIL_SLIDE_MS = 300;

const useIsFloating = (isPeeking: boolean, isPinned: boolean) => {
	const [isClosing, setIsClosing] = useState(false);
	const [wasPeeking, setWasPeeking] = useState(isPeeking);
	if (wasPeeking !== isPeeking) {
		setWasPeeking(isPeeking);
		setIsClosing(!isPeeking && !isPinned);
	}

	useEffect(() => {
		if (!isClosing) return;
		const timer = window.setTimeout(() => setIsClosing(false), RAIL_SLIDE_MS);
		return () => window.clearTimeout(timer);
	}, [isClosing]);

	return isPeeking || isClosing;
};

const useRailPeek = (isPinned: boolean) => {
	const [isHovered, setIsHovered] = useState(false);
	const [isSearchFocused, setIsSearchFocused] = useState(false);
	const hoverTimerRef = useRef<number>();

	useEffect(() => () => window.clearTimeout(hoverTimerRef.current), []);

	const cancel = useCallback(() => {
		window.clearTimeout(hoverTimerRef.current);
		setIsHovered(false);
	}, []);

	return {
		isPeeking: !isPinned && (isHovered || isSearchFocused),
		cancel,
		peekHandlers: {
			onPointerEnter: () => {
				hoverTimerRef.current = window.setTimeout(() => setIsHovered(true), PEEK_DELAY_MS);
			},
			onPointerLeave: cancel,
			onFocus: (event: FocusEvent) => setIsSearchFocused(event.target instanceof HTMLInputElement),
			onBlur: () => setIsSearchFocused(false),
		},
	};
};

export type SettingsWindowSidebarProps = {
	sidebar: SettingsWindowSidebarState;
	header: ReactNode;
	search?: ReactNode;
	hidden?: boolean;
	children: ReactNode;
};

const SidebarTabs = ({ children }: { children: ReactNode }) => (
	<SidebarContent className="min-h-0 px-1">
		<SidebarGroup className="pt-1">
			<SidebarGroupContent>{children}</SidebarGroupContent>
		</SidebarGroup>
	</SidebarContent>
);

const RailSearch = ({ children }: { children: ReactNode }) => (
	<div className="relative">
		<div className="transition-opacity duration-300 group-data-[collapsible=icon]:opacity-0">{children}</div>
		<Icon
			className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-secondary-fg opacity-0 transition-opacity duration-300 group-data-[collapsible=icon]:opacity-100"
			icon="search"
		/>
	</div>
);

const PinButton = ({ isPinned, onClick }: { isPinned: boolean; onClick: () => void }) => {
	const label = t(isPinned ? "enterprise.admin.hide-sidebar" : "enterprise.admin.pin-sidebar");
	return (
		<Tooltip>
			<TooltipTrigger asChild>
				<IconButton
					aria-label={label}
					className="absolute right-0 top-0 size-8 shrink-0 text-secondary-fg transition-opacity duration-300 group-data-[collapsible=icon]:pointer-events-none group-data-[collapsible=icon]:opacity-0"
					icon="panel-left"
					onClick={onClick}
					size="sm"
					variant="ghost"
				/>
			</TooltipTrigger>
			<TooltipContent side="right">{label}</TooltipContent>
		</Tooltip>
	);
};

/** The sections on the left: a rail of icons when unpinned, opening over the form on hover. */
export const SettingsWindowRail = ({ sidebar, header, search, hidden, children }: SettingsWindowSidebarProps) => {
	const { isPinned, togglePinned } = sidebar;
	const { isPeeking, cancel, peekHandlers } = useRailPeek(isPinned);
	const isRail = !isPinned && !isPeeking;
	const isFloating = useIsFloating(isPeeking, isPinned);

	return (
		<div
			className={cn(
				"relative shrink-0",
				isPinned ? "w-60" : "w-14 transition-[width] duration-300 ease-out motion-reduce:transition-none",
			)}
			style={hidden ? { display: "none" } : undefined}
		>
			<div
				{...peekHandlers}
				className={cn(
					"group absolute inset-y-0 left-0 z-30 flex flex-col overflow-hidden border-r border-secondary-border",
					"transition-[width,box-shadow] duration-300 ease-out motion-reduce:transition-none",
					"bg-glass-window",
					isFloating && "shadow-soft-lg backdrop-glass-regular",
					TRANSLUCENT_MENU_PLATES,
					SUB_ITEMS_LIKE_ITEMS,
					RAIL_GROUP_LABELS,
					isRail ? cn("w-14", RAIL_COLLAPSED) : "w-60",
				)}
				data-collapsible={isRail ? "icon" : undefined}
			>
				<div className="flex h-full w-60 flex-col bg-black/5 dark:bg-white/5">
					<SidebarHeader className="gap-3 px-3 pb-3 pt-3">
						<div className="relative flex min-h-8 items-center">
							<div className="min-w-0 pr-9 transition-opacity duration-300 group-data-[collapsible=icon]:opacity-0">
								{header}
							</div>
							<PinButton
								isPinned={isPinned}
								onClick={() => {
									cancel();
									togglePinned();
								}}
							/>
							<Icon
								className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-secondary-fg opacity-0 transition-opacity duration-300 group-data-[collapsible=icon]:opacity-100"
								icon="panel-left"
							/>
						</div>
						{search && <RailSearch>{search}</RailSearch>}
					</SidebarHeader>
					<SidebarTabs>{children}</SidebarTabs>
				</div>
			</div>
		</div>
	);
};

/** On a phone the sections are a list of their own; picking one slides its page over it. */
export const SettingsWindowPhoneList = ({ sidebar, header, search, hidden, children }: SettingsWindowSidebarProps) => {
	const { phoneScreen } = sidebar;

	return (
		<div
			className={cn(
				"flex flex-col bg-black/5 transition-transform duration-300 ease-out motion-reduce:transition-none dark:bg-white/5",
				TRANSLUCENT_MENU_PLATES,
				SUB_ITEMS_LIKE_ITEMS,
				PHONE_LIST_WITHOUT_ACTIVE,
				phoneScreen === "search" ? "shrink-0" : "min-h-0 flex-1",
				phoneScreen === "page" && "-translate-x-1/4",
				sidebar.isLeavingSearch && "transition-none",
			)}
			style={hidden ? { display: "none" } : undefined}
		>
			<SidebarHeader className="gap-3 px-4 pb-3 pt-4">
				{header}
				{search}
			</SidebarHeader>
			{phoneScreen !== "search" && <SidebarTabs>{children}</SidebarTabs>}
		</div>
	);
};

export const phoneMainClassName = ({ phoneScreen, isLeavingSearch }: SettingsWindowSidebarState) =>
	phoneScreen === "search"
		? "flex min-h-0 min-w-0 flex-1 flex-col"
		: cn(
				"absolute inset-0 z-10 flex min-h-0 min-w-0 flex-col bg-primary-bg",
				"transition-[transform,visibility] duration-300 ease-out motion-reduce:transition-none",
				phoneScreen === "page" ? "translate-x-0" : "invisible translate-x-full",
				isLeavingSearch && "transition-none",
			);
