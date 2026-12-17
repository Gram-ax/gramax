import t from "@ext/localization/locale/translate";
import { GlassToolbarButton, GlassToolbarIcon } from "@ui-kit/GlassToolbar";

interface HTMLActionsProps {
	openEditor: () => void;
	openPreview: () => void;
}

const HTMLActions = ({ openEditor, openPreview }: HTMLActionsProps) => {
	const tooltip = t("edit2");
	const previewTooltip = t("widget-expand");

	return (
		<>
			<GlassToolbarButton aria-label={tooltip} onClick={openEditor} tooltipText={tooltip}>
				<GlassToolbarIcon icon="pencil" />
			</GlassToolbarButton>
			<GlassToolbarButton aria-label={previewTooltip} onClick={openPreview} tooltipText={previewTooltip}>
				<GlassToolbarIcon icon="maximize-2" />
			</GlassToolbarButton>
		</>
	);
};

export default HTMLActions;
