import t from "@ext/localization/locale/translate";
import { PanelHeaderButton } from "@ui-kit/FloatingPanel";

type InboxPanelActionsProps = {
	disabled: boolean;
	onAdd: () => void;
};

export const InboxPanelActions = ({ disabled, onAdd }: InboxPanelActionsProps) => (
	<PanelHeaderButton disabled={disabled} icon="plus" label={t("inbox.add-note")} onClick={onAdd} size="sm" />
);
