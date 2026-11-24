import { useSettingsWriteLock } from "@ext/enterprise/components/admin/contexts/ConfigStorageStatusContext";
import { Button } from "@ext/enterprise/components/admin/ui-kit/Button";
import { WithTooltip } from "@ext/enterprise/components/admin/ui-kit/WithTooltip";
import t from "@ext/localization/locale/translate";
import { Icon } from "@ui-kit/Icon";
import { PageState, PageStateButtonGroup, PageStateDescription, PageStateTitle } from "@ui-kit/PageState";

interface PluginsEmptyStateProps {
	onUploadClick: () => void;
}

export const PluginsEmptyState = ({ onUploadClick }: PluginsEmptyStateProps) => {
	const { locked, hint } = useSettingsWriteLock();
	return (
		<PageState>
			<PageStateTitle>{t("plugins.list.no-plugins-title")}</PageStateTitle>
			<PageStateDescription>{t("plugins.list.no-plugins-description")}</PageStateDescription>
			<PageStateButtonGroup>
				<WithTooltip tooltip={hint}>
					<Button disabled={locked} onClick={onUploadClick}>
						<Icon icon="plus" size="md" />
						{t("plugins.list.upload-button")}
					</Button>
				</WithTooltip>
			</PageStateButtonGroup>
		</PageState>
	);
};
