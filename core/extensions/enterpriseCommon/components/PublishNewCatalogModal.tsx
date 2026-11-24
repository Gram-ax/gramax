import { useBusyCheck } from "@core-ui/hooks/useBusyCheck";
import { getRepositoryNameByTitle } from "@ext/enterpriseCommon/logic/Catalog/getRepositoryNameByTitle";
import ConnectFields from "@ext/git/actions/Source/GitLab/components/ConnectFields";
import type GitSourceData from "@ext/git/core/model/GitSourceData.schema";
import t from "@ext/localization/locale/translate";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button, LoadingButtonTemplate } from "@ui-kit/Button";
import { Dialog, DialogBody, DialogContent } from "@ui-kit/Dialog";
import { Form, FormField, FormFooter, FormHeader, FormStack } from "@ui-kit/Form";
import { Input } from "@ui-kit/Input";
import { useCallback, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";

const formSchema = z.object({
	repositoryName: z
		.string({ message: t("must-be-not-empty") })
		.trim()
		.min(1, { message: t("must-be-not-empty") }),
	catalogTitle: z.string(),
	group: z.string().optional(),
});

type ConnectStorageResult =
	| { success: true }
	| { success: false; errorCode: "REPOSITORY_ALREADY_EXISTS" | "NO_DEFAULT_GROUP" }
	| undefined;

export interface PublishGroupPicker {
	source: GitSourceData;
	/** `null` when the server could not tell: the error is already shown. */
	isRepositoryNameTaken: (group: string, repositoryName: string) => Promise<boolean | null>;
}

export const PublishNewCatalogModal = ({
	onClose,
	connectStorage,
	initialCatalogTitle,
	initialRepositoryName,
	askGroup = false,
	groupPicker,
}: {
	onClose: () => void;
	connectStorage: (
		newCatalogTitle: string,
		newRepositoryName: string,
		group?: string,
	) => Promise<ConnectStorageResult>;
	initialCatalogTitle: string;
	initialRepositoryName: string;
	/** The workspace has no default group: the user picks one. Needs `groupPicker`. */
	askGroup?: boolean;
	groupPicker?: PublishGroupPicker;
}) => {
	const [isOpen, setIsOpen] = useState(true);
	const [isRepositoryNameTouched, setIsRepositoryNameTouched] = useState(false);
	const [isGroupAsked, setIsGroupAsked] = useState(askGroup && !!groupPicker);
	const [isNameChecking, setIsNameChecking] = useState(false);

	const form = useForm<z.infer<typeof formSchema>>({
		resolver: zodResolver(formSchema),
		mode: "onChange",
		defaultValues: {
			repositoryName: initialRepositoryName,
			catalogTitle: initialCatalogTitle,
		},
	});

	const [isLoading, setIsLoading] = useState(false);
	const repositoryNameFieldValue = form.watch("repositoryName");
	const groupFieldValue = form.watch("group");

	const setNameTakenError = useCallback(
		() => form.setError("repositoryName", { message: t("enterprise.init-repo.already-exists") }),
		[form],
	);

	const { start: checkRepositoryName } = useBusyCheck({
		busyKind: "repository-name-check",
		delayMs: 0,
		check: async (isCurrent, group: string, repositoryName: string) => {
			const isTaken = await groupPicker.isRepositoryNameTaken(group, repositoryName);
			if (
				!isCurrent() ||
				isTaken === null ||
				form.getValues("repositoryName") !== repositoryName ||
				form.getValues("group") !== group
			)
				return;

			if (isTaken) setNameTakenError();
			else form.clearErrors("repositoryName");
		},
		onSettled: () => setIsNameChecking(false),
	});

	const onOpenChange = useCallback(
		(open: boolean) => {
			setIsOpen(open);
			if (!open) onClose();
		},
		[onClose],
	);

	const handleSubmit = useCallback(
		async (formData: z.infer<typeof formSchema>) => {
			setIsLoading(true);
			try {
				const result = await connectStorage(
					formData.catalogTitle,
					formData.repositoryName,
					isGroupAsked ? formData.group : undefined,
				);
				if (result?.success === false && result.errorCode === "REPOSITORY_ALREADY_EXISTS") {
					setNameTakenError();
					return;
				}
				if (result?.success === false && result.errorCode === "NO_DEFAULT_GROUP") {
					setIsGroupAsked(true);
					return;
				}
				if (result?.success === true) onOpenChange(false);
			} finally {
				setIsLoading(false);
			}
		},
		[connectStorage, isGroupAsked, onOpenChange, setNameTakenError],
	);

	const handleGroupChange = useCallback(
		(group: string, onChange: (value: string) => void) => {
			onChange(group);
			setIsNameChecking(true);
			checkRepositoryName(group, form.getValues("repositoryName"));
		},
		[checkRepositoryName, form],
	);

	const handleCatalogTitleChange = useCallback(
		(value: string, onChange: (value: string) => void) => {
			onChange(value);
			if (!isRepositoryNameTouched) {
				form.setValue("repositoryName", getRepositoryNameByTitle(value), {
					shouldDirty: true,
					shouldValidate: true,
				});
			}
		},
		[form, isRepositoryNameTouched],
	);

	const handleRepositoryNameChange = useCallback(
		(value: string, onChange: (value: string) => void) => {
			setIsRepositoryNameTouched(true);
			form.clearErrors("repositoryName");
			onChange(value);
		},
		[form],
	);

	const isPublishDisabled = !repositoryNameFieldValue?.trim() || isNameChecking || (isGroupAsked && !groupFieldValue);

	return (
		<Dialog onOpenChange={onOpenChange} open={isOpen}>
			<DialogContent>
				<Form asChild {...form}>
					<form onSubmit={form.handleSubmit(handleSubmit)}>
						<FormHeader
							description={t("enterprise-cloud.forms.publish-new-catalog.description")}
							icon="folder-plus"
							title={t("enterprise-cloud.forms.publish-new-catalog.name")}
						/>
						<DialogBody>
							<FormStack>
								<p
									className="article !bg-transparent"
									dangerouslySetInnerHTML={{
										// biome-ignore lint/style/useNamingConvention: expected
										__html: t("enterprise-cloud.forms.publish-new-catalog.message").replace(
											"{{repositoryName}}",
											initialRepositoryName,
										),
									}}
								></p>
								<FormField
									control={({ field }) => (
										<Input
											{...field}
											onChange={(event) =>
												handleCatalogTitleChange(event.target.value, field.onChange)
											}
										/>
									)}
									name="catalogTitle"
									title={t("forms.catalog-edit-props.props.title.name")}
								/>
								<FormField
									control={({ field }) => (
										<Input
											{...field}
											onChange={(event) =>
												handleRepositoryNameChange(event.target.value, field.onChange)
											}
										/>
									)}
									name="repositoryName"
									required
									title={t("enterprise-cloud.forms.publish-new-catalog.repository-name")}
								/>
								{isGroupAsked && (
									<FormField
										control={({ field }) => (
											<ConnectFields
												onChange={({ path }) => handleGroupChange(path, field.onChange)}
												source={groupPicker.source}
											/>
										)}
										name="group"
										required
										title={t("group")}
									/>
								)}
							</FormStack>
						</DialogBody>
						<FormFooter
							primaryButton={
								isLoading ? (
									<LoadingButtonTemplate
										text={t("enterprise-cloud.buttons.publish")}
										variant="primary"
									/>
								) : (
									<Button
										disabled={isPublishDisabled}
										startIcon="cloud-upload"
										type="submit"
										variant="primary"
									>
										{t("enterprise-cloud.buttons.publish")}
									</Button>
								)
							}
						/>
					</form>
				</Form>
			</DialogContent>
		</Dialog>
	);
};
