import TagInputWithKeyboard from "@components/Atoms/TagInputWithKeyboard";
import LfsPatternsEditor from "@core/GitLfs/components/LfsPatternsEditor";
import { customLfsExclude, DEFAULT_LFS_EXCLUDE } from "@core/GitLfs/logic/autoLfsAttachments";
import { AdminSettingRow } from "@ext/enterprise/components/admin/ui-kit/AdminSettingRow";
import t from "@ext/localization/locale/translate";
import { SettingsGroup } from "@ext/settings/components/shared";
import type { WorkspaceLfsConfig } from "@ext/workspace/WorkspaceConfig";
import { Switch } from "@ui-kit/Switch";
import { useCallback } from "react";
import { withLfsChange } from "../../model/workspaceLfsSettings";
import type { WorkspaceSettings } from "../../types/WorkspaceComponent";

interface WorkspaceLfsProps {
	localSettings: WorkspaceSettings;
	setLocalSettings: React.Dispatch<React.SetStateAction<WorkspaceSettings>>;
}

export function WorkspaceLfs({ localSettings, setLocalSettings }: WorkspaceLfsProps) {
	const lfs = localSettings.git?.lfs;

	// One writer for the whole block, so setting any of the three cannot drop the other two.
	const updateLfs = useCallback(
		(changed: Partial<WorkspaceLfsConfig>) => {
			setLocalSettings((prev) => ({
				...prev,
				git: { ...prev.git, lfs: withLfsChange(prev.git?.lfs, changed) },
			}));
		},
		[setLocalSettings],
	);

	return (
		<SettingsGroup title={t("workspace.lfs-section-title")}>
			<AdminSettingRow
				control={
					<Switch
						checked={lfs?.auto ?? false}
						onCheckedChange={(next) => updateLfs({ auto: next })}
						size="sm"
					/>
				}
				id="workspace.lfs.auto"
				layout="inline"
			/>

			{lfs?.auto ? (
				<AdminSettingRow
					control={
						<TagInputWithKeyboard
							// Locked here for the same reason the catalog locks them: they hold either way, and
							// a list that hid them would read as a list that does not apply them.
							lockedValues={DEFAULT_LFS_EXCLUDE}
							onChange={(values) => updateLfs({ exclude: values })}
							placeholder={t("forms.catalog-edit-props.props.lfs.exclude.placeholder")}
							value={customLfsExclude(lfs?.exclude)}
						/>
					}
					id="workspace.lfs.exclude"
				/>
			) : (
				<AdminSettingRow
					control={
						<LfsPatternsEditor
							description={t("workspace.lfs-section-description")}
							onChange={(values) => updateLfs({ patterns: values })}
							value={lfs?.patterns ?? []}
						/>
					}
					hideText
					id="workspace.lfs.patterns"
				/>
			)}
		</SettingsGroup>
	);
}
