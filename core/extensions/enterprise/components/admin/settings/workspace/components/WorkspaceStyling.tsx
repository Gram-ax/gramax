import { AdminSettingRow } from "@ext/enterprise/components/admin/ui-kit/AdminSettingRow";
import { Button } from "@ext/enterprise/components/admin/ui-kit/Button";
import t from "@ext/localization/locale/translate";
import { SettingsGroup } from "@ext/settings/components/shared";
import EditStyles from "@ext/workspace/components/EditStyles";
import { IconButton } from "@ui-kit/Button";
import { FileInput, type FileValue, Input } from "@ui-kit/Input";
import type { WorkspaceSettings } from "../types/WorkspaceComponent";

const toBase64 = (str) => btoa(String.fromCharCode(...new TextEncoder().encode(str)));

const readSvg = async (file: File) => new TextDecoder().decode(await file.arrayBuffer());

interface LogoUploadProps {
	id: string;
	logo: string | undefined;
	background: string;
	onChange: (logo: string | undefined) => void;
}

const LogoUpload = ({ id, logo, background, onChange }: LogoUploadProps) => {
	if (!logo)
		return (
			<FileInput
				accept="image/svg+xml"
				chooseButtonText={t("select")}
				className="w-full"
				onChange={async (file: FileValue) => {
					if (!file || !(file instanceof File)) return;
					onChange(await readSvg(file));
				}}
				placeholder={t("file-input.select-file")}
			/>
		);

	return (
		<div className="flex w-full items-center gap-2">
			<div
				className="flex h-10 min-w-0 flex-1 items-center justify-center rounded-md"
				style={{ backgroundColor: background }}
			>
				<img alt="logo" className="h-8 w-full" src={`data:image/svg+xml;base64,${toBase64(logo)}`} />
			</div>
			<IconButton icon="x" onClick={() => onChange(undefined)} variant="outline" />
			<div className="relative cursor-pointer">
				<Input
					accept="image/svg+xml"
					className="absolute top-0 h-full w-full cursor-pointer opacity-0 file:cursor-pointer"
					id={id}
					onChange={async (e) => {
						const file = e.target.files?.[0];
						if (!file) return;
						onChange(await readSvg(file));
					}}
					type="file"
					variant="plain"
				/>
				<IconButton icon="upload" variant="outline" />
			</div>
		</div>
	);
};

interface WorkspaceStylingProps {
	localSettings: WorkspaceSettings;
	setLocalSettings: React.Dispatch<React.SetStateAction<WorkspaceSettings>>;
}

export function WorkspaceStyling({ localSettings, setLocalSettings }: WorkspaceStylingProps) {
	return (
		<SettingsGroup title={t("workspace.appearance")}>
			<AdminSettingRow
				control={
					<LogoUpload
						background="#f4f4f4"
						id="style.logo"
						logo={localSettings.style?.logo}
						onChange={(logo) => setLocalSettings((prev) => ({ ...prev, style: { ...prev.style, logo } }))}
					/>
				}
				controlWidth="field"
				id="workspace.logo-light"
				layout="inline"
			/>
			<AdminSettingRow
				control={
					<LogoUpload
						background="#151828"
						id="style.logoDark"
						logo={localSettings.style?.logoDark}
						onChange={(logoDark) =>
							setLocalSettings((prev) => ({ ...prev, style: { ...prev.style, logoDark } }))
						}
					/>
				}
				controlWidth="field"
				id="workspace.logo-dark"
				layout="inline"
			/>
			<AdminSettingRow
				control={
					<EditStyles
						customCss={localSettings.style?.css || ""}
						setCustomCss={(css: string) => {
							setLocalSettings((prev) => ({
								...prev,
								style: { ...prev.style, css },
							}));
						}}
					>
						<Button variant="outline">{t("edit2")}</Button>
					</EditStyles>
				}
				id="workspace.css"
				layout="inline"
			/>
		</SettingsGroup>
	);
}
