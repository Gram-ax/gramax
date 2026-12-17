import { cn } from "@core-ui/utils/cn";
import t from "@ext/localization/locale/translate";
import { IconButton } from "@ui-kit/Button";
import { DialogDescription, DialogTitle } from "@ui-kit/Dialog";
import { OverflowTooltip } from "@ui-kit/Tooltip/OverflowTooltip";
import type { ReactNode } from "react";
import { WINDOW_DRAG_HANDLE_ATTRIBUTE, WINDOW_DRAG_HANDLE_CLASS } from "./useSettingsWindowGeometry";
import { useSettingsWindowSidebarState } from "./useSettingsWindowSidebar";

export interface SectionHeaderProps {
	title: ReactNode;
	titleClassName?: string;
	description?: ReactNode;
	/** In the window's top bar, which keeps the room for the close button itself and sets the actions apart by a gap. */
	inTopBar?: boolean;
}

export const SectionHeader = ({ title, titleClassName, description, inTopBar }: SectionHeaderProps) => {
	const sidebar = useSettingsWindowSidebarState();
	if (sidebar?.isPhone && sidebar.phoneScreen === "search") return null;

	return (
		<div
			{...{ [WINDOW_DRAG_HANDLE_ATTRIBUTE]: true }}
			// In the scrolling content the window's close button floats over the header's end: the header keeps clear of it.
			className={cn("flex items-start gap-1", !inTopBar && "pr-7", WINDOW_DRAG_HANDLE_CLASS)}
		>
			{sidebar?.isPhone && sidebar.phoneScreen === "page" && (
				<IconButton
					aria-label={t("go-back")}
					className="-my-1 -ml-2 shrink-0"
					icon="chevron-left"
					onClick={sidebar.backToList}
					type="button"
					variant="text"
				/>
			)}
			<div className="flex min-w-0 flex-col gap-0.5">
				<DialogTitle
					className={cn(
						"flex items-center gap-2 text-[15px] leading-5 lg:text-[15px] lg:leading-5",
						titleClassName,
					)}
				>
					{title}
				</DialogTitle>
				{description && (
					// Two lines at most, so the actions beside the title do not stretch the header; the rest is in a tooltip.
					<DialogDescription className="text-[13px] leading-[18px] lg:text-[13px] lg:leading-[18px]">
						<OverflowTooltip className="line-clamp-2" tooltipClassName="max-w-md">
							{description}
						</OverflowTooltip>
					</DialogDescription>
				)}
			</div>
		</div>
	);
};
