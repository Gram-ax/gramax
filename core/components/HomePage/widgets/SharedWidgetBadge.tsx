import { TooltipIconButton } from "@components/Atoms/TooltipIconButton";
import t from "@ext/localization/locale/translate";
import { stopDragStart } from "./widgetEdit";

/** Marks a widget of the shared view in the personal view's edit mode, and covers it so only the badge is reachable. */
const SharedWidgetBadge = () => (
	<>
		<div className="absolute inset-0 z-[1]" data-shared-widget-cover />
		<TooltipIconButton
			className="absolute top-2 right-2 z-[2] flex size-6 items-center justify-center rounded-md bg-primary-bg text-muted"
			icon="users"
			onKeyDown={stopDragStart}
			onPointerDown={stopDragStart}
			size="xs"
			tooltip={t("widget-shared-tip")}
			type="button"
			variant="ghost"
		/>
	</>
);

export default SharedWidgetBadge;
