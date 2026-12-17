import UnsavedChangesModal from "@components/UnsavedChangesModal";
import ModalToOpenService from "@core-ui/ContextServices/ModalToOpenService/ModalToOpenService";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import { GesErrorAlert } from "@ext/enterprise/components/admin/ui-kit/GesErrorAlert";
import { GesErrorBlock } from "@ext/enterprise/components/admin/ui-kit/TabErrorBlock";
import { TabInitialLoader } from "@ext/enterprise/components/admin/ui-kit/TabInitialLoader";
import { type GesErrorCode, toGesErrorCode } from "@ext/enterprise/errors/GesError";
import { useOrganizationSettingsNavigation } from "@ext/enterprise-cloud/components/organizationSettings/OrganizationSettingsNavigationContext";
import useSwitchOrganization from "@ext/enterprise-cloud/components/useSwitchOrganization";
import {
	type DeleteOrganizationResponse,
	GesCloudApi,
	type Organization,
	type OrganizationListItem,
} from "@ext/enterprise-cloud/GesCloudApi";
import { useGesCloudOrganizationStore } from "@ext/enterprise-cloud/ui-logic/stores/GesCloudOrganizationStore/GesCloudOrganizationStore.provider";
import { useIsCurrentOrganizationOwner } from "@ext/enterprise-cloud/ui-logic/stores/GesCloudOrganizationStore/useIsCurrentOrganizationOwner";
import t from "@ext/localization/locale/translate";
import { SettingsFormField, SettingsRow, settingsLabelClassName } from "@ext/settings/components/shared";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button, LoadingButtonTemplate } from "@ui-kit/Button";
import { Form } from "@ui-kit/Form";
import { Icon } from "@ui-kit/Icon";
import { Input } from "@ui-kit/Input";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { StickyHeader } from "../../components/StickyHeader";
import { DeleteOrganizationModal } from "./DeleteOrganizationModal";

const formSchema = z.object({
	name: z
		.string()
		.trim()
		.min(1, { message: t("must-be-not-empty") }),
});

const GesCloudOrganizationComponent = () => {
	const { url: gesCloudUrl } = PageDataContextService.value.conf.enterpriseCloud;
	const gesCloudApi = useMemo(() => new GesCloudApi(gesCloudUrl), [gesCloudUrl]);

	const [organization, setOrganization] = useState<Organization | null>(null);
	const [isLoading, setIsLoading] = useState(true);
	const [isSaving, setIsSaving] = useState(false);
	const [loadError, setLoadError] = useState<GesErrorCode | null>(null);
	const [saveError, setSaveError] = useState<GesErrorCode | null>(null);

	const { fetchOrganizationsFromApi, removeOrganization, organizations } = useGesCloudOrganizationStore((state) => ({
		fetchOrganizationsFromApi: state.fetchOrganizationsFromApi,
		removeOrganization: state.removeOrganization,
		organizations: state.organizations,
	}));
	const isOwner = useIsCurrentOrganizationOwner();
	const { switchOrganization } = useSwitchOrganization({ showRefusalModal: true });
	const [showDeleteModal, setShowDeleteModal] = useState(false);

	const form = useForm<z.infer<typeof formSchema>>({
		resolver: zodResolver(formSchema),
		mode: "onChange",
		defaultValues: {
			name: "",
		},
	});

	const loadOrganization = useCallback(async () => {
		setIsLoading(true);
		setLoadError(null);
		try {
			const orgData = await gesCloudApi.getOrganization();
			setOrganization(orgData);
			form.setValue("name", orgData.name);
		} catch (error) {
			setLoadError(toGesErrorCode(error));
		} finally {
			setIsLoading(false);
		}
	}, [gesCloudApi, form]);

	useEffect(() => {
		void loadOrganization();
	}, [loadOrganization]);

	const [pendingAction, setPendingAction] = useState<(() => void) | undefined>(undefined);

	const handleSave = useCallback(
		async (values: z.infer<typeof formSchema>) => {
			if (!organization) return;

			setIsSaving(true);
			setSaveError(null);

			try {
				await gesCloudApi.updateOrganization(values.name);
				setOrganization({ ...organization, name: values.name });
				fetchOrganizationsFromApi(gesCloudApi);
			} catch (error) {
				setSaveError(toGesErrorCode(error));
			} finally {
				setIsSaving(false);
				pendingAction?.();
				setPendingAction(undefined);
			}
		},
		[organization, gesCloudApi, pendingAction, fetchOrganizationsFromApi],
	);

	const isFormDirty = organization !== null && form.watch("name").trim() !== organization.name;
	const isFormValid = form.formState.isValid;
	const canSubmit = isFormDirty && isFormValid && !isSaving;

	const [showUnsavedModal, setShowUnsavedModal] = useState(false);

	const { subscribeToNavigation, subscribeToModalClose } = useOrganizationSettingsNavigation();

	useEffect(() => {
		const unsubscribeOnNavigation = subscribeToNavigation((event) => {
			if (isFormDirty) {
				setShowUnsavedModal(true);
				setPendingAction(() => event.execute);
			} else event.execute();
		});
		const unsubscribeOnModalClose = subscribeToModalClose((event) => {
			if (isFormDirty) {
				setShowUnsavedModal(true);
				setPendingAction(() => event.execute);
			} else event.execute();
		});
		return () => {
			unsubscribeOnNavigation();
			unsubscribeOnModalClose();
		};
	}, [subscribeToNavigation, subscribeToModalClose, isFormDirty]);

	const handleSaveAndProceed = useCallback(() => {
		void form.handleSubmit(handleSave)();
		setShowUnsavedModal(false);
		setPendingAction(undefined);
	}, [form.handleSubmit, handleSave]);

	const handleDontSaveAndProceed = useCallback(() => {
		setShowUnsavedModal(false);
		pendingAction?.();
		setPendingAction(undefined);
	}, [pendingAction]);

	const handleCancelAction = useCallback(() => {
		setShowUnsavedModal(false);
		setPendingAction(undefined);
	}, []);

	const handleOrganizationDeleted = useCallback(
		async (next: DeleteOrganizationResponse) => {
			if (organization) removeOrganization(organization.id);
			const existingNext = organizations.find(
				(item) => item.type === "organization" && item.organizationInfo.id === next.organizationId,
			);
			const targetOrganization: OrganizationListItem = existingNext ?? {
				type: "organization",
				organizationInfo: {
					id: next.organizationId,
					name: next.organizationId,
					redirectUrl: next.redirectUrl,
					apiUrl: "",
					current: false,
					isOwner: true,
				},
			};
			setShowDeleteModal(false);
			const result = await switchOrganization(targetOrganization, () => ModalToOpenService.resetValue());
			if (result === "failed") ModalToOpenService.resetValue();
		},
		[organization, organizations, removeOrganization, switchOrganization],
	);

	if (isLoading) {
		return <TabInitialLoader />;
	}

	return (
		<div>
			<StickyHeader
				actions={
					<>
						{isSaving ? (
							<LoadingButtonTemplate
								text={t("enterprise-cloud.org-settings.organization.save")}
								variant="primary"
							/>
						) : (
							<Button disabled={!canSubmit} onClick={form.handleSubmit(handleSave)} variant="primary">
								<Icon icon="save" />
								{t("enterprise-cloud.org-settings.organization.save")}
							</Button>
						)}
					</>
				}
				title={t("enterprise-cloud.org-settings.pages.organization")}
			/>
			<GesErrorAlert code={saveError} serverUrl={gesCloudUrl} />
			{loadError && <GesErrorBlock code={loadError} onRetry={loadOrganization} serverUrl={gesCloudUrl} />}
			{!loadError && (
				<div className="settings-content">
					<Form {...form} className="border-0">
						<form onSubmit={form.handleSubmit(handleSave)}>
							<SettingsFormField
								controlWidth="field"
								layout="inline"
								name="name"
								render={(field) => (
									<Input
										placeholder={t("enterprise-cloud.org-settings.organization.name.placeholder")}
										{...field}
									/>
								)}
								required
								title={t("enterprise-cloud.org-settings.organization.name.label")}
							/>
							{isOwner && organization && (
								<SettingsRow
									control={
										<Button
											onClick={() => setShowDeleteModal(true)}
											status="error"
											type="button"
											variant="outline"
										>
											<Icon icon="trash" />
											{t("enterprise-cloud.org-settings.organization.delete.button")}
										</Button>
									}
									description={t("enterprise-cloud.org-settings.organization.delete.description")}
									label={
										<span className={settingsLabelClassName}>
											{t("enterprise-cloud.org-settings.organization.delete.title")}
										</span>
									}
									layout="inline"
									settingId="delete-organization"
								/>
							)}
						</form>
					</Form>
				</div>
			)}
			{showDeleteModal && organization && (
				<DeleteOrganizationModal
					gesCloudApi={gesCloudApi}
					gesCloudUrl={gesCloudUrl}
					onClose={() => setShowDeleteModal(false)}
					onDeleted={handleOrganizationDeleted}
					organizationName={organization.name}
				/>
			)}
			<UnsavedChangesModal
				isOpen={showUnsavedModal}
				onDontSave={handleDontSaveAndProceed}
				onOpenChange={handleCancelAction}
				onSave={handleSaveAndProceed}
			/>
		</div>
	);
};

export default GesCloudOrganizationComponent;
