import FormSkeleton from "@components/Atoms/FormSkeleton";
import { normalizeCatalogTitle } from "@core/FileStructue/Catalog/catalogTitle";
import validateEncodingSymbolsUrl from "@core/utils/validateEncodingSymbolsUrl";
import { CatalogCardPreview } from "@ext/catalog/actions/propsEditor/components/CatalogCardPreview";
import { useCatalogPropsEditorActions } from "@ext/catalog/actions/propsEditor/logic/useCatalogPropsEditorActions";
import {
	CATALOG_TITLE_CHECK_FAILED_MESSAGE,
	useCatalogTitleValidation,
} from "@ext/catalog/actions/propsEditor/logic/useCatalogTitleValidation";
import { useRevealInvalidField } from "@ext/catalog/actions/propsEditor/logic/useRevealInvalidField";
import { CatalogSettingRow } from "@ext/catalog/actions/settings/components/CatalogSettingRow";
import { ObjectNotificationSettings } from "@ext/enterprise/notifications/subscriptions/ObjectNotificationSettings";
import {
	isObjectNotificationTab,
	type ObjectNotificationTab,
} from "@ext/enterprise/notifications/subscriptions/objectNotificationsTab";
import { useObjectSubscriptionDraft } from "@ext/enterprise/notifications/subscriptions/useObjectSubscriptionDraft";
import t from "@ext/localization/locale/translate";
import { useReportSettingsDirty } from "@ext/settings/components/SettingsDirtyContext";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@ui-kit/Button";
import { Retry } from "@ui-kit/ErrorState";
import { Loader } from "@ui-kit/Loader";
import { SettingsForm } from "@ui-kit/SettingsWindow";
import { useMemo, useRef, useState } from "react";
import { type UseFormReturn, useForm } from "react-hook-form";
import type { CatalogSettingsModalProps, FormData } from "../logic/createFormSchema";
import { createFormSchema } from "../logic/createFormSchema";
import { SectionComponent, type SettingsTab } from "./Sections";

export type CatalogEditorTab = SettingsTab | ObjectNotificationTab;

export interface CatalogPropsEditorBodyProps {
	activeTab: CatalogEditorTab;
	hideOpenInGit?: boolean;
	onActiveTabChange: (tab: SettingsTab) => void;
	onSubmit?: CatalogSettingsModalProps["onSubmit"];
	onClose: () => void;
	startUpdatingProps?: CatalogSettingsModalProps["startUpdatingProps"];
}

const CatalogPropsEditorBody = ({
	activeTab,
	hideOpenInGit,
	onActiveTabChange,
	onSubmit: onSubmitParent,
	onClose,
	startUpdatingProps,
}: CatalogPropsEditorBodyProps) => {
	const [isFormLoading, setIsFormLoading] = useState(true);
	const [isRetryingTitleCheck, setIsRetryingTitleCheck] = useState(false);
	const {
		allCatalogNames,
		reservedCatalogNames,
		getOriginalProps,
		onSubmit,
		isLoading,
		onToggleAutoLfs,
		autoLfsChecking,
		lfsKnown,
	} = useCatalogPropsEditorActions(onClose);
	const { checkWhileTyping, checkBeforeSave, cancelTitleCheck } = useCatalogTitleValidation();
	const originalTitle = useRef("");
	const titleValidationMode = useRef<"save" | "retry" | undefined>(undefined);

	const resolvers = useMemo(() => {
		const options = { allCatalogNames, reservedCatalogNames, validateEncodingSymbolsUrl };
		return {
			standard: zodResolver(createFormSchema(options)),
			typing: zodResolver(createFormSchema({ ...options, checkTitle: checkWhileTyping })),
			freshTitle: zodResolver(createFormSchema({ ...options, checkTitle: checkBeforeSave })),
		};
	}, [allCatalogNames, reservedCatalogNames, checkWhileTyping, checkBeforeSave]);

	const form: UseFormReturn<FormData> = useForm<FormData>({
		resolver: async (values, context, options) => {
			const mode = titleValidationMode.current;
			titleValidationMode.current = undefined;
			// React Hook Form parses the entire schema on field edits.
			const editingTitle = options.names?.length === 1 && options.names[0] === "title";
			if (!mode && !editingTitle) return resolvers.standard(values, context, options);

			const title = normalizeCatalogTitle(values.title);
			if (!title || values.title.length < 2 || title === originalTitle.current) {
				cancelTitleCheck();
				return resolvers.standard(values, context, options);
			}

			if (mode === "save") {
				const result = await resolvers.standard(values, context, options);
				if (Object.keys(result.errors).length || title !== normalizeCatalogTitle(values.title)) return result;
			}

			if (mode) cancelTitleCheck();
			else if (form.getFieldState("title").error) form.clearErrors("title");
			const resolve = mode ? resolvers.freshTitle : resolvers.typing;
			const result = await resolve(values, context, options);
			if (mode && title !== normalizeCatalogTitle(values.title))
				return resolvers.standard(values, context, options);
			return result;
		},
		defaultValues: async () => {
			const props = await getOriginalProps();
			originalTitle.current = normalizeCatalogTitle(props.title);
			setIsFormLoading(false);
			return { ...props };
		},
		mode: "onChange",
	});

	const notificationsActive = isObjectNotificationTab(activeTab);
	const draft = useObjectSubscriptionDraft("", notificationsActive);
	const settingsDirty = form.formState.isDirty || draft.dirty;
	useReportSettingsDirty(settingsDirty);
	const { formRef, revealInvalidField } = useRevealInvalidField(onActiveTabChange);
	const saving = isLoading || draft.state.saving || form.formState.isSubmitting;
	const isSaveDisabled = saving || isRetryingTitleCheck;
	const titleCheckFailed = form.formState.errors.title?.message === t(CATALOG_TITLE_CHECK_FAILED_MESSAGE);

	const retryTitleCheck = async () => {
		if (isSaveDisabled) return;
		const title = normalizeCatalogTitle(form.getValues("title"));
		setIsRetryingTitleCheck(true);
		try {
			titleValidationMode.current = "retry";
			await form.trigger("title");
			if (title !== normalizeCatalogTitle(form.getValues("title"))) void form.trigger("title");
		} finally {
			setIsRetryingTitleCheck(false);
		}
	};

	const submitForm = async () => {
		if (isSaveDisabled) return;
		if (!form.formState.isDirty && (notificationsActive || draft.dirty)) {
			if (await draft.saveChanges()) onClose();
			return;
		}
		const submittedTitle = normalizeCatalogTitle(form.getValues("title"));
		const isSubmittedTitleCurrent = () => submittedTitle === normalizeCatalogTitle(form.getValues("title"));
		titleValidationMode.current = "save";
		await form.handleSubmit(async (data) => {
			if (!isSubmittedTitleCurrent()) return;
			if (!(await draft.saveChanges())) return;
			if (!isSubmittedTitleCurrent()) return;
			startUpdatingProps?.();
			await onSubmit(
				data as Parameters<typeof onSubmit>[0],
				form.formState.defaultValues as Parameters<typeof onSubmit>[1],
			);
			onSubmitParent?.(await getOriginalProps());
		}, revealInvalidField)();
		if (!isSubmittedTitleCurrent()) void form.trigger("title");
	};

	const saveButton = (
		<Button
			disabled={isSaveDisabled || (notificationsActive && (draft.unavailable || !settingsDirty))}
			onClick={notificationsActive ? submitForm : undefined}
			type={notificationsActive ? "button" : "submit"}
			variant="primary"
		>
			{saving && <Loader size="sm" />}
			{t("save")}
		</Button>
	);

	if (notificationsActive)
		return (
			<ObjectNotificationSettings
				embeddedSaveButton={saveButton}
				itemRefPath=""
				section={activeTab}
				state={draft.state}
			/>
		);

	return (
		<FormSkeleton form={form} isLoading={isFormLoading}>
			<SettingsForm
				form={form}
				formRef={formRef}
				onSubmit={(event) => {
					event.preventDefault();
					void submitForm();
				}}
				primaryButton={saveButton}
			>
				<SectionComponent
					activeTab={activeTab}
					autoLfsChecking={autoLfsChecking}
					form={form}
					hideOpenInGit={hideOpenInGit}
					lfsKnown={lfsKnown}
					onClose={onClose}
					onToggleAutoLfs={onToggleAutoLfs(form)}
					titleRetry={
						titleCheckFailed && (
							<Retry
								className="p-0 text-xs"
								disabled={isSaveDisabled}
								iconClassName="h-3 w-3"
								onClick={() => void retryTitleCheck()}
								startIcon="rotate-ccw"
								type="button"
							>
								{t("retry")}
							</Retry>
						)
					}
				/>
				{activeTab === "general" && (
					<div className="shrink-0 border-t border-secondary-border px-5">
						<CatalogSettingRow control={<CatalogCardPreview form={form} />} hideText id="preview" />
					</div>
				)}
			</SettingsForm>
		</FormSkeleton>
	);
};

export default CatalogPropsEditorBody;
