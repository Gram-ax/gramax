import t from "@ext/localization/locale/translate";
import { DropdownMenuItem, DropdownMenuSeparator } from "@ui-kit/Dropdown";
import { Icon } from "@ui-kit/Icon";
import { MAXIMIZED_PANEL_Z_INDEX } from "../../constants";
import { usePanelWindowActions } from "../../hooks/usePanelWindowActions";
import { useFloatingPanelStore } from "../../store/useFloatingPanelStore";
import type { PanelId } from "../../types/FloatingPanelTypes";
import { PanelHeaderButton } from "./PanelHeaderButton";
import { PanelHeaderMenuGroup } from "./PanelHeaderMenuGroup";

const ABOVE_MAXIMIZED_PANEL = { zIndex: MAXIMIZED_PANEL_Z_INDEX };

const usePanelWindowState = (id: PanelId) => {
	const isDocked = useFloatingPanelStore((state) => !!state.panels[id]?.dockedSide);
	const isMaximized = useFloatingPanelStore((state) => !!state.panels[id]?.isMaximized);
	const canDock = useFloatingPanelStore((state) => state.isRightDockZoneAvailable === true);

	return { isDocked, isMaximized, canDock, actions: usePanelWindowActions(id) };
};

export const PanelWindowActions = ({ id }: { id: PanelId }) => {
	const { isDocked, isMaximized, actions } = usePanelWindowState(id);

	if (isDocked)
		return (
			<PanelHeaderButton
				icon="picture-in-picture-2"
				label={t("floating-panel.undock")}
				onClick={actions.undock}
			/>
		);

	if (isMaximized)
		return <PanelHeaderButton icon="minimize" label={t("floating-panel.restore")} onClick={actions.restore} />;

	return (
		<PanelHeaderMenuGroup contentStyle={ABOVE_MAXIMIZED_PANEL} icon="maximize" label={t("floating-panel.actions")}>
			<PanelWindowMenuItems id={id} />
		</PanelHeaderMenuGroup>
	);
};

export const PanelWindowMenuItems = ({ id }: { id: PanelId }) => {
	const { isDocked, isMaximized, canDock, actions } = usePanelWindowState(id);

	if (isDocked)
		return (
			<DropdownMenuItem onSelect={actions.undock}>
				<Icon icon="picture-in-picture-2" />
				{t("floating-panel.undock")}
			</DropdownMenuItem>
		);

	if (isMaximized)
		return (
			<DropdownMenuItem onSelect={actions.restore}>
				<Icon icon="minimize" />
				{t("floating-panel.restore")}
			</DropdownMenuItem>
		);

	return (
		<>
			{canDock && (
				<DropdownMenuItem onSelect={actions.dockRight}>
					<Icon icon="panel-right" />
					{t("floating-panel.dock-right")}
				</DropdownMenuItem>
			)}
			<DropdownMenuItem onSelect={actions.maximize}>
				<Icon icon="expand" />
				{t("floating-panel.maximize")}
			</DropdownMenuItem>
			<DropdownMenuSeparator />
			<DropdownMenuItem onSelect={actions.resetSize}>
				<Icon icon="rotate-ccw" />
				{t("floating-panel.reset-size")}
			</DropdownMenuItem>
		</>
	);
};
