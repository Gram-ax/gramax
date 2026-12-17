import type DefaultError from "@ext/errorHandlers/logic/DefaultError";
import t from "@ext/localization/locale/translate";
import { SettingsFormField } from "@ext/settings/components/shared";
import EditStyles from "@ext/workspace/components/EditStyles";
import LogoUploader, { type UpdateResource } from "@ext/workspace/components/LogoUploader";
import { Button } from "@ui-kit/Button";
import { SettingsSection } from "@ui-kit/SettingsWindow";
import { memo, useCallback, useMemo } from "react";
import type { FieldValues, UseFormReturn } from "react-hook-form";

interface EditWorkspaceAssetsProps {
	lightLogo?: string;
	darkLogo?: string;
	deleteLightLogo?: () => void;
	deleteDarkLogo?: () => void;
	updateLightLogo?: UpdateResource;
	updateDarkLogo?: UpdateResource;
	customCss?: string;
	setCustomCss?: (css: string) => void;
	isLoadingDark?: boolean;
	isLoadingLight?: boolean;
	form: UseFormReturn<FieldValues>;
}

const EditWorkspaceAssets = memo((props: EditWorkspaceAssetsProps) => {
	const {
		deleteLightLogo,
		deleteDarkLogo,
		updateLightLogo,
		updateDarkLogo,
		lightLogo,
		darkLogo,
		setCustomCss,
		customCss,
		form,
	} = props;

	const defaultLightFileInfo = useMemo(() => {
		if (!lightLogo) return;

		return { name: "logo_for_light.svg", url: lightLogo };
	}, [lightLogo]);

	const defaultDarkFileInfo = useMemo(() => {
		if (!darkLogo) return;

		return { name: "logo_for_dark.svg", url: darkLogo };
	}, [darkLogo]);

	const onChange = useCallback(
		(name: "logo.light" | "logo.dark") => {
			form.setError(name, { message: null });
		},
		[form],
	);

	const onError = useCallback(
		(name: "logo.light" | "logo.dark", error: DefaultError) => {
			form.setError(name, { message: error.message });
		},
		[form],
	);

	return (
		<SettingsSection description={t("workspace.tab-descriptions.appearance")} title={t("workspace.appearance")}>
			<SettingsFormField
				controlWidth="field"
				description={t("file-input.both-themes-if-no-dark")}
				layout="inline"
				name="logo.light"
				render={(_field, fieldState) => (
					<LogoUploader
						defaultFileInfo={defaultLightFileInfo}
						deleteResource={deleteLightLogo}
						error={fieldState.error?.message}
						onChange={() => onChange("logo.light")}
						onError={(error) => onError("logo.light", error)}
						updateResource={updateLightLogo}
					/>
				)}
				title={t("file-input.logo-light")}
			/>

			<SettingsFormField
				controlWidth="field"
				description={t("file-input.dark-theme-only")}
				layout="inline"
				name="logo.dark"
				render={(_field, fieldState) => (
					<LogoUploader
						defaultFileInfo={defaultDarkFileInfo}
						deleteResource={deleteDarkLogo}
						error={fieldState.error?.message}
						onChange={() => onChange("logo.dark")}
						onError={(error) => onError("logo.dark", error)}
						updateResource={updateDarkLogo}
					/>
				)}
				title={t("file-input.logo-dark")}
			/>

			<SettingsFormField
				description={t("workspace.css-styles-description")}
				layout="inline"
				name="cssStyles"
				render={() => (
					<EditStyles customCss={customCss} setCustomCss={setCustomCss}>
						<Button startIcon="palette" type="button" variant="outline">
							{t("edit2")}
						</Button>
					</EditStyles>
				)}
				title={t("workspace.css-style")}
			/>
		</SettingsSection>
	);
});

export default EditWorkspaceAssets;
