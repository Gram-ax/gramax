import t from "@ext/localization/locale/translate";
import { DropdownMenu, DropdownMenuContent, DropdownMenuSeparator, DropdownMenuTrigger } from "@ui-kit/Dropdown";
import { Icon } from "@ui-kit/Icon";
import { Indicator } from "@ui-kit/Indicator";
import { ComponentVariantProvider } from "@ui-kit/Providers";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";
import { MotionConfig, type Transition } from "motion/react";
import { type ReactNode, type RefObject, useLayoutEffect, useMemo, useRef } from "react";
import { MAXIMIZED_PANEL_Z_INDEX } from "../../constants";
import type { PanelId } from "../../types/FloatingPanelTypes";
import { FloatingTriggerButton } from "../FloatingTriggerButton";
import { PanelHeaderActionPresence } from "./PanelHeaderActionPresence";
import { PanelHeaderActionsContext } from "./PanelHeaderActionsContext";
import { PanelWindowActions, PanelWindowMenuItems } from "./PanelWindowActions";
import { useHeaderActionsScope } from "./useHeaderActionsScope";
import { useHeaderOverflow } from "./useHeaderOverflow";
import { useOverflowOpenRequest } from "./useOverflowOpenRequest";

const RESIZE_TRANSITION: Transition = {
	type: "spring",
	visualDuration: 0.2,
	bounce: 0,
	opacity: { duration: 0.12, ease: "easeOut" },
};
const AT_ONCE: Transition = { duration: 0 };
const ABOVE_MAXIMIZED_PANEL = { zIndex: MAXIMIZED_PANEL_Z_INDEX };

interface PanelHeaderActionsProps {
	id: PanelId;
	children?: ReactNode;
}

export const PanelHeaderActions = ({ id, children }: PanelHeaderActionsProps) => {
	const { hiddenCount, animated, setActionWidths } = useHeaderOverflow(id);
	const overflowAnchorRef = useRef<HTMLButtonElement>(null);
	const { openRequest, requestOpen, consumeOpenRequest, onMenuOpenChange, onMenuCloseAutoFocus } =
		useOverflowOpenRequest();

	const overflow = useMemo(
		() => ({ hiddenCount, overflowAnchorRef, openRequest, requestOpen, consumeOpenRequest }),
		[hiddenCount, openRequest, requestOpen, consumeOpenRequest],
	);
	const bar = useHeaderActionsScope("bar", overflow);

	useLayoutEffect(() => setActionWidths(bar.widths), [bar.widths, setActionWidths]);

	return (
		<MotionConfig reducedMotion="user" transition={animated ? RESIZE_TRANSITION : AT_ONCE}>
			<PanelHeaderActionsContext.Provider value={bar.scope}>{children}</PanelHeaderActionsContext.Provider>
			{/* «…» takes the window action's place and carries it, so opening it costs no room */}
			<PanelHeaderActionPresence hiddenCount={hiddenCount} visible={hiddenCount === 0}>
				<PanelWindowActions id={id} />
			</PanelHeaderActionPresence>
			<PanelHeaderActionPresence hiddenCount={hiddenCount} visible={hiddenCount > 0}>
				<ComponentVariantProvider variant="glass">
					<DropdownMenu modal={false} onOpenChange={onMenuOpenChange}>
						<OverflowTrigger anchorRef={overflowAnchorRef} indicator={bar.hiddenIndicator} />
						<DropdownMenuContent
							align="end"
							onCloseAutoFocus={onMenuCloseAutoFocus}
							style={ABOVE_MAXIMIZED_PANEL}
						>
							<OverflowMenuItems overflow={overflow}>{children}</OverflowMenuItems>
							<DropdownMenuSeparator />
							<PanelWindowMenuItems id={id} />
						</DropdownMenuContent>
					</DropdownMenu>
				</ComponentVariantProvider>
			</PanelHeaderActionPresence>
		</MotionConfig>
	);
};

const OverflowTrigger = ({ anchorRef, indicator }: { anchorRef: RefObject<HTMLButtonElement>; indicator: boolean }) => (
	<Tooltip>
		<TooltipTrigger asChild>
			<DropdownMenuTrigger asChild>
				<FloatingTriggerButton
					aria-label={t("more-actions")}
					className="relative"
					data-testid="floating-panel-overflow"
					ref={anchorRef}
				>
					<Icon className="h-3.5 w-3.5" icon="ellipsis" />
					{indicator && (
						<Indicator className="absolute right-1 top-1 rounded-full bg-status-info" size="sm" />
					)}
				</FloatingTriggerButton>
			</DropdownMenuTrigger>
		</TooltipTrigger>
		<TooltipContent side="bottom" style={ABOVE_MAXIMIZED_PANEL}>
			{t("more-actions")}
		</TooltipContent>
	</Tooltip>
);

const OverflowMenuItems = ({
	overflow,
	children,
}: {
	overflow: Parameters<typeof useHeaderActionsScope>[1];
	children: ReactNode;
}) => {
	const menu = useHeaderActionsScope("menu", overflow);

	return <PanelHeaderActionsContext.Provider value={menu.scope}>{children}</PanelHeaderActionsContext.Provider>;
};
