import PageDataContext from "@core-ui/ContextServices/PageDataContext";
import { useDiffStore } from "@core-ui/stores/DiffStore/DiffStore.provider";
import { useIsRevision } from "@ext/git/actions/Revisions/logic/hooks/useIsRevision";
import { useIsRevisionCompare } from "@ext/git/actions/Revisions/logic/hooks/useIsRevisionCompare";
import { useDiffToggle } from "@ext/git/core/Diff/logic/hooks/useDiffToggle";
import { useIsDiffView } from "@ext/git/core/Diff/logic/hooks/useIsDiffView";
import t from "@ext/localization/locale/translate";
import { useIsStorageConnected } from "@ext/storage/logic/utils/useStorage";
import { GlassToolbarIcon, GlassToolbarToggleButton } from "@ui-kit/GlassToolbar";

export interface ToolbarDiffToggleProps {
	active?: boolean;
	onToggle?: () => void;
	disabled?: boolean;
}

export const ToolbarDiffToggle = ({ active, onToggle, disabled }: ToolbarDiffToggleProps) => {
	const isReadOnly = PageDataContext.value.conf.isReadOnly;
	const isDiffView = useIsDiffView();
	const isRevision = useIsRevision();
	const isRevisionCompare = useIsRevisionCompare();
	const toggleDiffMode = useDiffToggle();
	const diffEnabled = useDiffStore((state) => !!state?.diff);
	const isStorageConnected = useIsStorageConnected();

	if (!isStorageConnected) return null;

	return (
		<GlassToolbarToggleButton
			active={active ?? diffEnabled}
			data-testid="tb-diff-toggler"
			disabled={disabled ?? ((!isRevision && !isDiffView && isReadOnly) || isRevisionCompare)}
			onClick={onToggle ?? toggleDiffMode}
			tooltipText={t("editor.diff")}
		>
			<GlassToolbarIcon icon="diff" />
		</GlassToolbarToggleButton>
	);
};
