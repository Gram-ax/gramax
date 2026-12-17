import { getExecutingEnvironment } from "@app/resolveModule/env";
import { usePlatform } from "@core-ui/hooks/usePlatform";
import t from "@ext/localization/locale/translate";
import { PopoverIconPicker } from "@ext/markdown/elements/icon/edit/components/IconPicker/PopoverIconPicker";
import type { SidebarItem } from "@ext/settings/components/AppSettingsSidebarTabsRenderer";
import { useReportSettingsDirty } from "@ext/settings/components/SettingsDirtyContext";
import AiSettingsFields from "@ext/settings/components/sections/AiSettingsFields";
import ServicesSection from "@ext/settings/components/sections/ServicesSection";
import { SettingsEmptyState, SettingsFormField } from "@ext/settings/components/shared";
import { createAiSchema, servicesSchema } from "@ext/settings/logic/formSchema";
import { useUpdateSettings } from "@ext/settings/logic/hooks";
import EditCustomTheme from "@ext/workspace/components/EditCustomTheme";
import { useWorkspaceEditorActions } from "@ext/workspace/components/logic/useWorkspaceEditorActions";
import { getWorkspaceServicesDiff } from "@ext/workspace/components/logic/workspaceServicesDiff";
import { useWorkspaceAi } from "@ext/workspace/components/useWorkspaceAi";
import type { ClientWorkspaceConfig } from "@ext/workspace/WorkspaceConfig";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@ui-kit/Button";
import { ConfirmPopover } from "@ui-kit/ConfirmPopover";
import { Input } from "@ui-kit/Input";
import { Loader } from "@ui-kit/Loader";
import { SettingsForm, SettingsSection } from "@ui-kit/SettingsWindow";
import { useCallback } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";

export const WORKSPACE_TABS = {
	general: { type: "button", key: "general", icon: "settings" as const, label: "name" },
	appearance: { type: "button", key: "appearance", icon: "id-card" as const, label: "workspace.appearance" },
	services: { type: "button", key: "services", icon: "server" as const, label: "app-settings.tabs.services" },
	ai: { type: "button", key: "ai", icon: "sparkles" as const, label: "workspace.set-ai-server" },
} satisfies Record<string, SidebarItem>;

export type WorkspaceTab = (typeof WORKSPACE_TABS)[keyof typeof WORKSPACE_TABS]["key"];

export interface EditWorkspaceFormBodyProps {
	workspace: ClientWorkspaceConfig;
	activeTab?: WorkspaceTab;
	onSubmit?: (props: ClientWorkspaceConfig) => void;
	onClose?: () => void;
}

const EditWorkspaceFormBody = ({
	workspace,
	activeTab = "general",
	onSubmit: onSubmitParent,
	onClose,
}: EditWorkspaceFormBodyProps) => {
	const {
		originalProps,
		workspaces,
		pathPlaceholder,
		removeWorkspace,
		onSubmit,
		workspaceLogoProps,
		workspaceStyleProps,
	} = useWorkspaceEditorActions(workspace);

	const {
		saveData: saveAiData,
		checkServer: checkAiServer,
		getData: getAiData,
		checkToken: checkAiToken,
		isChecking: isAiChecking,
		isSaving: isAiSaving,
	} = useWorkspaceAi(workspace.path);

	const { isTauri, isDocportal } = usePlatform();
	const askPath = isTauri;

	const isNameUnique = (name: string) =>
		name.length > 0 && !workspaces.find((w) => w.path !== originalProps.path && w.name === name);

	const isPathValid = (path: string) => path.length > 0;

	const formSchema = z.object({
		name: z
			.string()
			.min(2, { message: t("space-name-min-length") })
			.refine(isNameUnique, { message: t("cant-be-same-name") }),
		icon: z.string().nullish(),
		logo: z.object({ light: z.null().optional(), dark: z.null().optional() }).optional(),
		path: z.optional(
			z
				.string()
				.min(2, { message: t("space-name-min-length") })
				.refine(isPathValid, { message: t("cant-be-same-path") }),
		),
		lfs: z.object({ patterns: z.optional(z.array(z.string())) }).optional(),
		settings: z
			.object({
				services: servicesSchema.optional(),
			})
			.optional(),
		ai: createAiSchema({
			checkServer: checkAiServer,
			checkToken: checkAiToken,
		}),
	});

	const form = useForm<z.infer<typeof formSchema>>({
		resolver: zodResolver(formSchema),
		defaultValues: async () => {
			const ai = await getAiData();
			return {
				...originalProps,
				lfsPatterns: originalProps.git?.lfs ?? [],
				settings: {
					services: {
						"web-editor": { endpoint: originalProps.settings?.services?.["web-editor"]?.endpoint ?? "" },
						auth: { endpoint: originalProps.settings?.services?.auth?.endpoint ?? "" },
						"diagram-renderer": {
							endpoint: originalProps.settings?.services?.["diagram-renderer"]?.endpoint ?? "",
						},
						"git-proxy": { endpoint: originalProps.settings?.services?.["git-proxy"]?.endpoint ?? "" },
					},
				},
				ai: { endpoint: ai?.aiApiUrl, token: ai?.aiToken },
			};
		},
		mode: "onChange",
	});

	useReportSettingsDirty(form.formState.isDirty);

	const onCloseHandler = useCallback(() => onClose?.(), [onClose]);
	// Only the web build deletes the workspace folder (WorkspaceManager.removeWorkspace).
	const deleteTextKey = getExecutingEnvironment() === "web" ? "workspace.delete.web" : "workspace.delete.desktop";
	const updateSettings = useUpdateSettings("workspace", workspace.path);

	const submitForm = useCallback(async () => {
		await form.handleSubmit(async (data) => {
			const origServices = originalProps.settings?.services ?? {};
			const newServices = data.settings?.services ?? {};
			const patch = getWorkspaceServicesDiff(origServices, newServices);

			if (Object.keys(patch).length > 0) {
				await updateSettings(patch);
			}

			if (data.ai)
				await saveAiData({
					apiUrl: data.ai.endpoint ?? "",
					token: data.ai.token ?? "",
				});

			await onSubmit(
				{
					name: data.name,
					icon: data.icon,
					path: data.path,
					settings: data.settings,
				},
				onCloseHandler,
			);
			onSubmitParent?.(data as ClientWorkspaceConfig);
		})();
	}, [form, originalProps, updateSettings, saveAiData, onSubmit, onCloseHandler, onSubmitParent]);

	const formSubmit = (e: React.FormEvent) => {
		e.preventDefault();
		return submitForm();
	};

	const renderGeneral = () => (
		<SettingsSection description={t("workspace.tab-descriptions.general")} title={t("name")}>
			<SettingsFormField
				controlWidth="field"
				layout="inline"
				name="name"
				render={(field) => (
					<Input {...field} autoFocus data-qa={t("name")} placeholder={t("workspace.enter-name")} />
				)}
				required
				title={t("name")}
			/>
			<SettingsFormField
				controlWidth="field"
				layout="inline"
				name="icon"
				render={(field) => (
					<PopoverIconPicker
						disable={["emoji", "file-input", "color"]}
						label={field.value ? field.value : t("icon")}
						onChange={(value) => "code" in value && field.onChange(value.code)}
						onClear={() => field.onChange(null)}
						value={field.value ? { code: field.value } : undefined}
					/>
				)}
				title={t("icon")}
			/>
			{askPath && (
				<SettingsFormField
					controlWidth="field"
					layout="inline"
					name="path"
					render={(field) => (
						<Input
							{...field}
							data-qa={t("working-directory")}
							placeholder={pathPlaceholder}
							readOnly
							title={field.value}
						/>
					)}
					required
					title={t("working-directory")}
				/>
			)}
		</SettingsSection>
	);

	const renderAppearance = () =>
		originalProps.path ? (
			<EditCustomTheme {...workspaceStyleProps} {...workspaceLogoProps} form={form} />
		) : (
			<SettingsSection description={t("workspace.tab-descriptions.appearance")} title={t("workspace.appearance")}>
				<SettingsEmptyState
					description={t("settings-empty.appearance-unavailable.description")}
					icon="id-card"
					title={t("settings-empty.appearance-unavailable.title")}
				/>
			</SettingsSection>
		);

	const renderAi = () => (
		<AiSettingsFields
			description={t("workspace.tab-descriptions.ai")}
			isChecking={isAiChecking}
			prefix="ai"
			title={t("workspace.set-ai-server")}
		/>
	);

	const renderServices = () => <ServicesSection disabled={isDocportal} prefix="settings.services" />;

	const renderTab = () => {
		if (activeTab === "appearance") return renderAppearance();
		if (activeTab === "services") return renderServices();
		if (activeTab === "ai") return renderAi();
		return renderGeneral();
	};

	return (
		<SettingsForm
			form={form}
			leftContent={
				<ConfirmPopover
					confirmText={t("delete")}
					onConfirm={() => removeWorkspace(onCloseHandler)}
					status="error"
					title={t(deleteTextKey)}
				>
					<Button type="button" variant="text">
						{t("delete")}
					</Button>
				</ConfirmPopover>
			}
			onSubmit={formSubmit}
			primaryButton={
				<Button disabled={!!isAiChecking || isAiSaving || isDocportal} type="submit" variant="primary">
					{isAiSaving && <Loader size="sm" />}
					{t("save")}
				</Button>
			}
		>
			{renderTab()}
		</SettingsForm>
	);
};

export default EditWorkspaceFormBody;
