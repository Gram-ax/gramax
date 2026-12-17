import useMediaQuery from "@core-ui/hooks/useMediaQuery";
import { cn } from "@core-ui/utils/cn";
import ModalErrorHandler from "@ext/errorHandlers/client/components/ModalErrorHandler";
import t from "@ext/localization/locale/translate";
import { SettingsNavigateProvider, type SettingsSearch, SettingsSearchInput } from "@ext/settings/components/shared";
import { Dialog, DialogClose, DialogContent, DialogTitle } from "@ui-kit/Dialog";
import { FloatingIconButton } from "@ui-kit/FloatingPanel/components/FloatingIconButton";
import { GlassPanel, WindowCloseButton } from "@ui-kit/GlassPanel";
import { Popover, PopoverContent, PopoverTrigger } from "@ui-kit/Popover";
import { SidebarProvider } from "@ui-kit/Sidebar";
import { TextOverflowTooltip } from "@ui-kit/Tooltip";
import { ResizableCornerIcon } from "ics-ui-kit/components/resizable";
import { Resizable } from "re-resizable";
import type { CSSProperties, ReactNode } from "react";
import { useCallback, useRef } from "react";
import { phoneMainClassName, SettingsWindowPhoneList, SettingsWindowRail } from "./SettingsWindowSidebar";
import { getSettingsWindowMaxSize, SETTINGS_WINDOW_MIN_SIZE, type SettingsWindowSize } from "./settingsWindowGeometry";
import {
	useSettingsWindowGeometry,
	WINDOW_DRAG_HANDLE_ATTRIBUTE,
	WINDOW_DRAG_HANDLE_CLASS,
} from "./useSettingsWindowGeometry";
import { SettingsWindowSidebarProvider, useSettingsWindowSidebar } from "./useSettingsWindowSidebar";

const FLOATING_WINDOW_QUERY = "(min-width: 1024px)";

// The kit slides its dialog in from the translate that centers it, and this window has no such translate.
// Its transition on everything would make the window trail behind the cursor.
export const WITHOUT_KIT_MOTION = {
	transition: "none",
	translate: "none",
	"--tw-enter-translate-x": 0,
	"--tw-enter-translate-y": 0,
	"--tw-exit-translate-x": 0,
	"--tw-exit-translate-y": 0,
} as CSSProperties;

const viewportSize = () => ({ width: window.innerWidth, height: window.innerHeight });

const SIDEBAR_WIDTH = { "--sidebar-width": "240px" } as CSSProperties;

export interface SettingsWindowProps {
	open: boolean;
	onDialogOpenChange: (next: boolean) => void;
	onClose: () => void;
	modalContentProps?: Record<string, unknown>;
	/** Names the level being configured — app, workspace or catalog. */
	title: string;
	/** What the whole window is for: behind the ⓘ next to its title. */
	about?: ReactNode;
	sidebarTabs: ReactNode;
	mainContent: ReactNode;
	confirmationDialog?: ReactNode;
	size?: SettingsWindowSize;
	expanded?: boolean;
	search?: SettingsSearch;
	/** Opened on a given section: on a phone that section shows instead of the list. */
	startOnPage?: boolean;
}

// Full screen there is nothing behind the window worth seeing, and a page sliding over the list must hide it.
const PHONE_FULL_SCREEN =
	"max-md:h-dvh max-md:max-h-none max-md:w-screen max-md:max-w-none max-md:rounded-none max-md:bg-primary-bg max-md:backdrop-blur-none";

const WindowTitle = ({ title, about }: { title: string; about?: ReactNode }) => (
	<div
		{...{ [WINDOW_DRAG_HANDLE_ATTRIBUTE]: true }}
		className={cn("flex min-w-0 items-center gap-1 pr-6", WINDOW_DRAG_HANDLE_CLASS)}
	>
		<DialogTitle className="-font-sans min-w-0 text-sm font-semibold leading-none tracking-normal text-primary-fg lg:text-sm lg:leading-none">
			<TextOverflowTooltip className="block">{title}</TextOverflowTooltip>
		</DialogTitle>
		{about && (
			<Popover>
				<PopoverTrigger asChild>
					<FloatingIconButton
						aria-label={`${title}: ${t("more")}`}
						className="-my-1 size-6 p-1"
						icon="info"
					/>
				</PopoverTrigger>
				<PopoverContent align="start" className="w-80 text-sm leading-relaxed">
					{about}
				</PopoverContent>
			</Popover>
		)}
	</div>
);

/** The one frame of app, workspace, catalog, article and GES settings: sections on the left, the form on the right. */
export const SettingsWindow = ({
	open,
	onDialogOpenChange,
	onClose,
	modalContentProps,
	title,
	about,
	sidebarTabs,
	mainContent,
	confirmationDialog,
	size: windowSize = "regular",
	expanded = false,
	search,
	startOnPage = false,
}: SettingsWindowProps) => {
	const sidebar = useSettingsWindowSidebar({ isSearching: !!search?.isSearching, startOnPage });
	const contentRef = useRef<HTMLDivElement>(null);
	const isFloatingViewport = useMediaQuery(FLOATING_WINDOW_QUERY);
	const canFloat = isFloatingViewport && !expanded;
	const { size, position, handleResizeStart, handleResize, handleResizeStop, startDragging, resetOnDoubleClick } =
		useSettingsWindowGeometry(open, windowSize);

	const handleNavigate = useCallback(() => {
		search?.setQuery("");
		sidebar.onNavigate();
	}, [search, sidebar.onNavigate]);

	return (
		<Dialog onOpenChange={onDialogOpenChange} open={open}>
			<GlassPanel asChild elevation="lg" material="window">
				<DialogContent
					data-modal-root
					{...modalContentProps}
					className={cn(
						"h-[min(800px,calc(100vh-2rem))] max-h-none overflow-visible border-0 p-0 shadow-glass-lg outline-hidden lg:max-h-none",
						!expanded && PHONE_FULL_SCREEN,
						expanded && "inset-2 h-auto w-auto md:inset-6 lg:inset-6",
					)}
					onDoubleClick={canFloat ? resetOnDoubleClick : undefined}
					onEscapeKeyDown={search?.onEscapeKeyDown}
					// The window itself, not its first button: a focused close would show its ring on every opening.
					onOpenAutoFocus={(event) => {
						event.preventDefault();
						if (!contentRef.current?.contains(document.activeElement)) contentRef.current?.focus();
					}}
					onPointerDown={canFloat ? startDragging : undefined}
					ref={contentRef}
					showCloseButton={false}
					size="L"
					style={
						expanded
							? {
									width: "auto",
									height: "auto",
									maxWidth: "none",
									maxHeight: "none",
									transform: "none",
									...WITHOUT_KIT_MOTION,
								}
							: canFloat
								? {
										left: position.x,
										top: position.y,
										width: "auto",
										height: "auto",
										maxWidth: "none",
										transform: "none",
										...WITHOUT_KIT_MOTION,
									}
								: undefined
					}
				>
					<Resizable
						className="rounded-[inherit]"
						enable={canFloat ? undefined : false}
						handleComponent={
							canFloat
								? {
										bottomRight: (
											<ResizableCornerIcon className="absolute bottom-[11px] right-[11px]" />
										),
									}
								: undefined
						}
						handleStyles={{
							topLeft: { zIndex: 60, cursor: "nwse-resize" },
							top: { zIndex: 60 },
							topRight: { zIndex: 60, cursor: "nesw-resize" },
							right: { zIndex: 60 },
							bottomRight: { zIndex: 60, cursor: "nwse-resize" },
							bottom: { zIndex: 60 },
							bottomLeft: { zIndex: 60, cursor: "nesw-resize" },
							left: { zIndex: 60 },
						}}
						maxHeight={canFloat ? getSettingsWindowMaxSize(viewportSize()).height : undefined}
						maxWidth={canFloat ? getSettingsWindowMaxSize(viewportSize()).width : undefined}
						minHeight={canFloat ? SETTINGS_WINDOW_MIN_SIZE.height : undefined}
						minWidth={canFloat ? SETTINGS_WINDOW_MIN_SIZE.width : undefined}
						onResize={handleResize}
						onResizeStart={handleResizeStart}
						onResizeStop={handleResizeStop}
						size={canFloat ? size : { width: "100%", height: "100%" }}
					>
						<div className="relative h-full overflow-hidden rounded-[inherit]">
							<DialogClose asChild>
								<WindowCloseButton hidden={expanded} />
							</DialogClose>
							<ModalErrorHandler onClose={onClose} onError={() => {}}>
								<SettingsNavigateProvider value={handleNavigate}>
									<SettingsWindowSidebarProvider value={sidebar}>
										<SettingsWindowBody
											about={about}
											expanded={expanded}
											mainContent={mainContent}
											search={search}
											sidebar={sidebar}
											sidebarTabs={sidebarTabs}
											title={title}
										/>
									</SettingsWindowSidebarProvider>
								</SettingsNavigateProvider>
							</ModalErrorHandler>
						</div>
					</Resizable>
				</DialogContent>
			</GlassPanel>
			{confirmationDialog}
		</Dialog>
	);
};

type SettingsWindowBodyProps = Pick<
	SettingsWindowProps,
	"title" | "about" | "sidebarTabs" | "mainContent" | "search"
> & {
	expanded: boolean;
	sidebar: ReturnType<typeof useSettingsWindowSidebar>;
};

const SettingsWindowBody = ({
	title,
	about,
	sidebarTabs,
	mainContent,
	search,
	expanded,
	sidebar,
}: SettingsWindowBodyProps) => {
	const Sections = sidebar.isPhone ? SettingsWindowPhoneList : SettingsWindowRail;
	const searchInput = search && (
		<SettingsSearchInput onChange={search.setQuery} placeholder={t("search.name")} value={search.query} />
	);

	return (
		<SidebarProvider
			className={cn(
				"relative h-full min-h-0 max-h-full overflow-hidden [&_ul]:!list-none [&_li]:leading-[unset] [&_li]:mb-0",
				sidebar.isPhone && !expanded && "flex-col",
			)}
			style={SIDEBAR_WIDTH}
		>
			<Sections
				header={<WindowTitle about={about} title={title} />}
				hidden={expanded}
				search={searchInput}
				sidebar={sidebar}
			>
				{sidebarTabs}
			</Sections>
			<main
				className={
					sidebar.isPhone && !expanded
						? phoneMainClassName(sidebar)
						: "flex min-h-0 flex-1 flex-col overflow-hidden"
				}
				ref={search?.rootRef}
			>
				{mainContent}
			</main>
		</SidebarProvider>
	);
};
