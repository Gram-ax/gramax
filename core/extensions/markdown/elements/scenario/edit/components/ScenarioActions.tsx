import type { IconCode } from "@components/Atoms/Icon/LucideIcon";
import t from "@ext/localization/locale/translate";
import type { ScenarioDisplay } from "@ext/markdown/elements/scenario/model/types";
import { GlassToolbarButton, GlassToolbarIcon, GlassToolbarText } from "@ui-kit/GlassToolbar";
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
	<>
		{displays.map((option) => (
			<GlassToolbarButton
				aria-pressed={display === option.value}
				data-state={display === option.value ? "on" : "off"}
				key={option.value}
				onClick={() => onDisplayChange(option.value)}
				tooltipText={t(`editor.scenario.${option.hint}` as never)}
			>
				<GlassToolbarIcon icon={option.icon} />
				<GlassToolbarText className="text-xs">{t(`editor.scenario.${option.label}` as never)}</GlassToolbarText>
			</GlassToolbarButton>
		))}
	</>
);

export default ScenarioActions;
