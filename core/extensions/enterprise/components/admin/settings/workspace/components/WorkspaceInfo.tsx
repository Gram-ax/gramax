import { SettingsSection } from "@ext/enterprise/components/admin/ui-kit/SettingsSection";
import { StyledField } from "@ext/enterprise/components/admin/ui-kit/StyledField";
import t from "@ext/localization/locale/translate";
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
		<SettingsSection contentClassName="space-y-4" title={t("enterprise.admin.workspace.main-info")}>
			<StyledField
				control={({ id }) => (
					<Input id={id} name="name" onChange={onInputChange} required value={localSettings.name} />
				)}
				title={t("enterprise.admin.workspace.workspace-name")}
			/>
			<StyledField
				control={({ id }) => (
					<Input
						disabled
						id={id}
						name="source.url"
						onChange={onInputChange}
						required
						value={localSettings.git.source.url}
					/>
				)}
				title={t("enterprise.admin.workspace.source-url")}
			/>
			<StyledField
				control={({ id }) => <Input disabled id={id} value="GitLab" />}
				title={t("enterprise.admin.workspace.source-type")}
			/>
			<WorkspaceDefaultGroup onChange={onDefaultGroupChange} value={localSettings.git.defaultGroup} />
		</SettingsSection>
	);
};
