import t from "@ext/localization/locale/translate";
import { TargetMenu } from "@ext/markdown/elements/scenario/edit/components/TargetPicker";
import type { ScenarioChoice, StepAttrs } from "@ext/markdown/elements/scenario/model/types";
import { GlassToolbar, GlassToolbarButton, GlassToolbarIcon, GlassToolbarText } from "@ui-kit/GlassToolbar";
import { ComponentVariantProvider } from "@ui-kit/Providers";
import type { ReactElement } from "react";

interface ChoiceActionsProps {
	choice: ScenarioChoice;
	steps: StepAttrs[];
	onSelect: (stepId: string) => void;
	onCreate: (title: string) => void;
	onDelete: () => void;
	onMenuOpenChange: (open: boolean) => void;
}

/** The toolbar of the answer being edited, over its row: where it leads and deleting it, apart from the step's toolbar. */
const ChoiceActions = ({ onDelete, onMenuOpenChange, ...menu }: ChoiceActionsProps): ReactElement => (
	<div className="absolute -top-11 right-0 z-10" data-qa="qa-scenario-choice-toolbar">
		<ComponentVariantProvider variant="glass">
			<GlassToolbar className="shadow-glass-xl">
				<TargetMenu {...menu} onOpenChange={onMenuOpenChange}>
					{/* Focusable: a press that keeps the focus is cancelled, and the menu would never hear it */}
					<GlassToolbarButton focusable tooltipText={t("editor.scenario.change-target")}>
						<GlassToolbarIcon icon="arrow-right" />
						<GlassToolbarText className="text-xs">{t("editor.scenario.choice-leads")}</GlassToolbarText>
						<GlassToolbarIcon icon="chevron-down" />
					</GlassToolbarButton>
				</TargetMenu>
				<GlassToolbarButton onClick={onDelete}>
					<GlassToolbarIcon icon="trash" />
					<GlassToolbarText className="text-xs">{t("editor.scenario.delete-choice")}</GlassToolbarText>
				</GlassToolbarButton>
			</GlassToolbar>
		</ComponentVariantProvider>
	</div>
);

export default ChoiceActions;
