import t from "@ext/localization/locale/translate";
import { SettingsFormField } from "@ext/settings/components/shared";
import { Input } from "@ui-kit/Input";
import { Loader } from "@ui-kit/Loader";
import { SettingsSection } from "@ui-kit/SettingsWindow";

// AI is a workspace-level setting. Writes flow through /api/settings/update,
// where the backend dispatcher routes `services.ai.*` at Level.workspace to the
// per-user cookie store (AiDataProvider) instead of the workspace YAML.
type Props = {
	prefix: string;
	isChecking?: boolean;
	title: string;
	description?: string;
};

const AiSettingsFields = ({ prefix, isChecking, title, description }: Props) => (
	<SettingsSection description={description} title={title}>
		<SettingsFormField
			controlWidth="field"
			description={t("workspace.ai-server-url-description")}
			layout="inline"
			name={`${prefix}.endpoint`}
			render={(field) => (
				<Input
					{...field}
					endIcon={isChecking ? <Loader size="md" style={{ padding: 0 }} /> : undefined}
					placeholder="https://your-ai-server.com"
					value={field.value ?? ""}
				/>
			)}
			title={t("workspace.ai-server-url")}
		/>
		<SettingsFormField
			controlWidth="field"
			description={t("workspace.ai-server-token-description")}
			layout="inline"
			name={`${prefix}.token`}
			render={(field) => (
				<Input {...field} placeholder="your-server-token" type="password" value={field.value ?? ""} />
			)}
			title={t("workspace.ai-server-token")}
		/>
	</SettingsSection>
);

export default AiSettingsFields;
