import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import { type GesErrorCode, toGesErrorCode } from "@ext/enterprise/errors/GesError";
import { getGesErrorDescription, getGesErrorTitle } from "@ext/enterprise/errors/getGesErrorText";
import {
	GesCloudApi,
	type OrganizationListItem,
	OwnedOrganizationsLimitError,
} from "@ext/enterprise-cloud/GesCloudApi";
import { useGesCloudAnalytics } from "@ext/enterprise-cloud/ui-logic/analytics/GesCloudAnalyticsProvider";
import t from "@ext/localization/locale/translate";
import { zodResolver } from "@hookform/resolvers/zod";
import { Alert, AlertDescription, AlertIcon, AlertTitle } from "@ui-kit/Alert";
import { Button, LoadingButtonTemplate } from "@ui-kit/Button";
import { Dialog, DialogBody, DialogContent } from "@ui-kit/Dialog";
import { Form, FormField, FormFooter, FormHeader, FormStack } from "@ui-kit/Form";
import { Input } from "@ui-kit/Input";
import { useCallback, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";

interface CreateOrganizationFormModalProps {
	onClose: () => void;
	onOrganizationCreated: (organization: OrganizationListItem) => void;
}

const MAX_ORGANIZATION_NAME_LENGTH = 255;

const createFormSchema = () =>
	z.object({
		name: z
			.string()
			.trim()
			.min(1, { message: t("must-be-not-empty") })
			.max(MAX_ORGANIZATION_NAME_LENGTH, { message: `${t("max-length")}${MAX_ORGANIZATION_NAME_LENGTH}` }),
	});

type FormValues = z.infer<ReturnType<typeof createFormSchema>>;

export const CreateOrganizationFormModal = ({ onClose, onOrganizationCreated }: CreateOrganizationFormModalProps) => {
	const [open, setOpen] = useState(true);
	const [isLoading, setIsLoading] = useState(false);
	const [errorCode, setErrorCode] = useState<GesErrorCode | null>(null);
	const [organizationsLimit, setOrganizationsLimit] = useState<number | null>(null);
	const { url: gesCloudUrl } = PageDataContextService.value.conf.enterpriseCloud;
	const gesCloudApi = useMemo(() => new GesCloudApi(gesCloudUrl), [gesCloudUrl]);
	const analytics = useGesCloudAnalytics();
	const formSchema = useMemo(createFormSchema, []);
	const form = useForm<FormValues>({
		resolver: zodResolver(formSchema),
		mode: "onChange",
		defaultValues: { name: "" },
	});

	const close = useCallback(() => {
		setOpen(false);
		onClose();
	}, [onClose]);

	const handleSubmit = useCallback(
		async ({ name }: FormValues) => {
			if (isLoading) return;
			setIsLoading(true);
			setErrorCode(null);
			setOrganizationsLimit(null);
			let created: Awaited<ReturnType<GesCloudApi["createOrganization"]>>;
			try {
				created = await gesCloudApi.createOrganization(name);
			} catch (cause) {
				setErrorCode(toGesErrorCode(cause));
				setOrganizationsLimit(cause instanceof OwnedOrganizationsLimitError ? (cause.limit ?? null) : null);
				setIsLoading(false);
				return;
			}

			setIsLoading(false);
			analytics?.track({ name: "organization_created", props: { organizationId: created.organizationId } });
			analytics?.flush();
			const organization: OrganizationListItem = {
				type: "organization",
				organizationInfo: {
					id: created.organizationId,
					name,
					redirectUrl: created.redirectUrl,
					apiUrl: created.apiUrl,
					current: false,
					isOwner: true,
				},
			};
			close();
			onOrganizationCreated(organization);
		},
		[analytics, close, gesCloudApi, isLoading, onOrganizationCreated],
	);

	return (
		<Dialog onOpenChange={(value) => !value && !isLoading && close()} open={open}>
			<DialogContent data-modal-root>
				<Form asChild {...form}>
					<form onSubmit={form.handleSubmit(handleSubmit)}>
						<FormHeader
							description={t("enterprise-cloud.create-organization.description")}
							icon="building"
							title={t("enterprise-cloud.create-organization.title")}
						/>
						<DialogBody>
							<FormStack>
								<FormField
									control={({ field }) => (
										<Input
											autoFocus
											placeholder={t("enterprise-cloud.create-organization.name-placeholder")}
											{...field}
										/>
									)}
									layout="vertical"
									name="name"
									required
									title={t("enterprise-cloud.create-organization.name")}
								/>
								{errorCode && (
									<Alert focus="high" role="alert" status="error">
										<AlertIcon icon="alert-circle" />
										<AlertTitle>
											{errorCode === "invalid"
												? t("enterprise-cloud.create-organization.errors.name-required")
												: errorCode === "owned-organizations-limit-exceeded"
													? t(
															"enterprise-cloud.create-organization.errors.limit-exceeded.title",
														)
													: getGesErrorTitle(errorCode)}
										</AlertTitle>
										{errorCode === "owned-organizations-limit-exceeded" &&
											organizationsLimit !== null && (
												<AlertDescription>
													{t(
														"enterprise-cloud.create-organization.errors.limit-exceeded.description",
													).replace("{{limit}}", String(organizationsLimit))}
												</AlertDescription>
											)}
										{errorCode !== "invalid" &&
											errorCode !== "owned-organizations-limit-exceeded" && (
												<AlertDescription>
													{getGesErrorDescription(errorCode, gesCloudUrl)}
												</AlertDescription>
											)}
									</Alert>
								)}
							</FormStack>
						</DialogBody>
						<FormFooter
							primaryButton={
								isLoading ? (
									<LoadingButtonTemplate text={t("enterprise-cloud.create-organization.create")} />
								) : (
									<Button disabled={!form.formState.isValid} type="submit">
										{t("enterprise-cloud.create-organization.create")}
									</Button>
								)
							}
							secondaryButton={
								<Button disabled={isLoading} onClick={close} type="button" variant="outline">
									{t("cancel")}
								</Button>
							}
						/>
					</form>
				</Form>
			</DialogContent>
		</Dialog>
	);
};
