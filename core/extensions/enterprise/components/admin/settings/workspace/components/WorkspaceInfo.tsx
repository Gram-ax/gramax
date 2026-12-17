import { AdminSettingRow } from "@ext/enterprise/components/admin/ui-kit/AdminSettingRow";
import t from "@ext/localization/locale/translate";
import { SettingsGroup } from "@ext/settings/components/shared";
import { Input } from "@ui-kit/Input";
import type { GitGroup, WorkspaceSettings } from "../types/WorkspaceComponent";
import { WorkspaceDefaultGroup } from "./WorkspaceDefaultGroup";

interface WorkspaceInfoProps {
	localSettings: WorkspaceSettings;
	onInputChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => void;
	onDefaultGroupChange: (group: GitGroup | null) => void;
}

export const WorkspaceInfoDefault = ({ localSettings, onInputChange, onDefaultGroupChange }: WorkspaceInfoProps) => {
	return (
		<SettingsGroup title={t("enterprise.admin.workspace.main-info")}>
			<AdminSettingRow
				control={<Input id="name" name="name" onChange={onInputChange} required value={localSettings.name} />}
				controlWidth="field"
				id="workspace.name"
				layout="inline"
			/>
			<AdminSettingRow
				control={
					<Input
						disabled
						id="source.url"
						name="source.url"
						onChange={onInputChange}
						required
						value={localSettings.git.source.url}
					/>
				}
				controlWidth="field"
				id="workspace.source-url"
				layout="inline"
			/>
			<AdminSettingRow
				control={<Input disabled value="GitLab" />}
				controlWidth="field"
				id="workspace.source-type"
				layout="inline"
			/>
			<WorkspaceDefaultGroup onChange={onDefaultGroupChange} value={localSettings.git.defaultGroup} />
		</SettingsGroup>
	);
};
