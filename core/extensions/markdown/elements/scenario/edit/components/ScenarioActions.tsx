import type { IconCode } from "@components/Atoms/Icon/LucideIcon";
import t from "@ext/localization/locale/translate";
import type { ScenarioDisplay } from "@ext/markdown/elements/scenario/model/types";
import {
	GlassToolbarIcon,
	GlassToolbarText,
	GlassToolbarToggleGroup,
	GlassToolbarToggleItem,
} from "@ui-kit/GlassToolbar";
import type { ReactElement } from "react";

interface ScenarioActionsProps {
	display: ScenarioDisplay;
	onDisplayChange: (display: ScenarioDisplay) => void;
}

const displays: { value: ScenarioDisplay; icon: IconCode; label: string; hint: string }[] = [
	{ value: "buttons", icon: "rectangle-horizontal", label: "display-buttons-short", hint: "display-buttons" },
	{ value: "list", icon: "list", label: "display-list-short", hint: "display-list" },
];

/** The toolbar of the scenario: how the reader picks answers in every step; the delete of the block follows it. */
const ScenarioActions = ({ display, onDisplayChange }: ScenarioActionsProps): ReactElement => (
	// onClick, not onValueChange: the ui-kit wrapper preventDefaults the click and Radix then skips its handler.
	<GlassToolbarToggleGroup type="single" value={display}>
		{displays.map((option) => (
			<GlassToolbarToggleItem
				active={display === option.value}
				aria-label={t(`editor.scenario.${option.hint}` as never)}
				key={option.value}
				onClick={() => onDisplayChange(option.value)}
				tooltipText={t(`editor.scenario.${option.hint}` as never)}
				value={option.value}
			>
				<GlassToolbarIcon icon={option.icon} />
				<GlassToolbarText className="text-xs">{t(`editor.scenario.${option.label}` as never)}</GlassToolbarText>
			</GlassToolbarToggleItem>
		))}
	</GlassToolbarToggleGroup>
);

export default ScenarioActions;
