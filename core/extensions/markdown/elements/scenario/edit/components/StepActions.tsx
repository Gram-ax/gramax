import t from "@ext/localization/locale/translate";
import { GlassToolbarButton, GlassToolbarIcon, GlassToolbarText } from "@ui-kit/GlassToolbar";
import type { ReactElement } from "react";

interface StepActionsProps {
	onDelete: () => void;
}

/** The toolbar of the step on view: deleting the step, named so it is not taken for deleting the scenario. */
const StepActions = ({ onDelete }: StepActionsProps): ReactElement => (
	<GlassToolbarButton data-qa="qa-scenario-delete-step" onClick={onDelete}>
		<GlassToolbarIcon icon="trash" />
		<GlassToolbarText className="text-xs">{t("editor.scenario.delete-step")}</GlassToolbarText>
	</GlassToolbarButton>
);

export default StepActions;
