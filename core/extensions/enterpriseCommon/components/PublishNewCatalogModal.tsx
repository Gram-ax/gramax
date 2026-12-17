import { CATALOG_TITLE_ALREADY_EXISTS, CATALOG_TITLE_CHECK_FAILED } from "@core/FileStructue/Catalog/catalogTitle";
import { useBusyCheck } from "@core-ui/hooks/useBusyCheck";
import { useDebounce } from "@core-ui/hooks/useDebounce";
import { getRepositoryNameByTitle } from "@ext/enterpriseCommon/logic/Catalog/getRepositoryNameByTitle";
import type { PrepareNewCatalogResult } from "@ext/enterpriseCommon/logic/Catalog/InitNewCatalogResult";
import ConnectFields from "@ext/git/actions/Source/GitLab/components/ConnectFields";
import type GitSourceData from "@ext/git/core/model/GitSourceData.schema";
import t from "@ext/localization/locale/translate";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button, LoadingButtonTemplate } from "@ui-kit/Button";
import { Dialog, DialogBody, DialogContent } from "@ui-kit/Dialog";
import { Retry } from "@ui-kit/ErrorState";
import { Form, FormField, FormFooter, FormHeader, FormStack } from "@ui-kit/Form";
import { Input } from "@ui-kit/Input";
import { Loader } from "@ui-kit/Loader";
import { useCallback, useEffect, useState } from "react";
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

type ConnectStorageResult = { success: true } | Extract<PrepareNewCatalogResult, { success: false }> | undefined;

type NameCheckResult = "available" | "taken" | "failed";

const usePublishNameCheck = <Args extends unknown[]>({
	busyKind,
	check,
	onTaken,
	initialAvailable,
	initialArgs,
}: {
	busyKind: "catalog-title-check" | "repository-name-check";
	check: (...args: Args) => Promise<boolean | undefined>;
	onTaken: () => void;
	initialAvailable?: boolean | null;
	initialArgs?: Args;
}) => {
	const [result, setResult] = useState<NameCheckResult | undefined>(() => {
		if (initialAvailable === null) return "failed";
		if (initialAvailable === undefined) return;
		return initialAvailable ? "available" : "taken";
	});
	const [initialCheck, setInitialCheck] = useState(initialArgs);
	const [showIndicator, setShowIndicator] = useState(false);
	const { start: scheduleIndicator, cancel: cancelIndicator } = useDebounce(setShowIndicator, 750);

	const hideIndicator = useCallback(() => {
		cancelIndicator();
		setShowIndicator(false);
	}, [cancelIndicator]);
	const markTaken = useCallback(() => {
		setResult("taken");
		onTaken();
	}, [onTaken]);
	const { start: startCheck, cancel: cancelCheck } = useBusyCheck({
		busyKind,
		check: async (isCurrent, ...args: Args) => {
			const available = await check(...args).catch(() => undefined);
			if (!isCurrent()) return;
			if (available === false) markTaken();
			else setResult(available === true ? "available" : "failed");
		},
		onSettled: hideIndicator,
	});

	const start = useCallback(
		(...args: Args) => {
			setResult(undefined);
			setShowIndicator(false);
			scheduleIndicator(true);
			startCheck(...args);
		},
		[scheduleIndicator, startCheck],
	);
	const cancel = useCallback(() => {
		cancelCheck();
		hideIndicator();
		setResult(undefined);
	}, [cancelCheck, hideIndicator]);

	useEffect(() => {
		if (!initialCheck) return;
		start(...initialCheck);
		setInitialCheck(undefined);
	}, [initialCheck, start]);

	return { start, cancel, showIndicator, result, markTaken, markFailed: () => setResult("failed") };
};

export const PublishNewCatalogModal = ({
	onClose,
	connectStorage,
	initialCatalogTitle,
	initialRepositoryName,
	initialRepositoryNameTaken = false,
	hasConfiguredRepositoryName = false,
	initialCatalogTitleAvailable,
	isCatalogTitleAvailable,
	isRepositoryNameAvailable,
	askGroup = false,
	groupSource,
}: {
	onClose: () => void;
	connectStorage: (
		newCatalogTitle: string,
		newRepositoryName: string,
		group?: string,
	) => Promise<ConnectStorageResult>;
	initialCatalogTitle: string;
	initialRepositoryName: string;
	initialRepositoryNameTaken?: boolean;
	hasConfiguredRepositoryName?: boolean;
	initialCatalogTitleAvailable?: boolean | null;
	isCatalogTitleAvailable: (title: string) => Promise<boolean | undefined>;
	isRepositoryNameAvailable: (repositoryName: string, group?: string) => Promise<boolean | undefined>;
	/** The workspace has no default group: the user picks one. */
	askGroup?: boolean;
	groupSource?: GitSourceData;
}) => {
	const [isOpen, setIsOpen] = useState(true);
	const [isRepositoryNameTouched, setIsRepositoryNameTouched] = useState(hasConfiguredRepositoryName);
	const [isGroupAsked, setIsGroupAsked] = useState(askGroup && !!groupSource);

	const form = useForm<z.infer<typeof formSchema>>({
		resolver: zodResolver(formSchema),
		mode: "onChange",
		defaultValues: {
			repositoryName: initialRepositoryName,
			catalogTitle: initialCatalogTitle,
		},
	});

	const [isLoading, setIsLoading] = useState(false);
	const catalogTitleFieldValue = form.watch("catalogTitle");
	const repositoryNameFieldValue = form.watch("repositoryName");
	const groupFieldValue = form.watch("group");
	const { getValues, setError } = form;

	const setTitleTakenError = useCallback(() => {
		setError("catalogTitle", {
			message: t("forms.catalog-edit-props.props.title.already-exists"),
		});
	}, [setError]);

	useEffect(() => {
		if (initialCatalogTitleAvailable === false) setTitleTakenError();
	}, [initialCatalogTitleAvailable, setTitleTakenError]);

	const setRepositoryNameTakenError = useCallback(() => {
		setError("repositoryName", {
			message: t("enterprise-cloud.forms.publish-new-catalog.repository-name-taken"),
		});
	}, [setError]);

	useEffect(() => {
		if (initialRepositoryNameTaken) setRepositoryNameTakenError();
	}, [initialRepositoryNameTaken, setRepositoryNameTakenError]);

	const {
		start: checkRepositoryName,
		cancel: cancelRepositoryNameCheck,
		showIndicator: showRepositoryNameIndicator,
		result: repositoryNameResult,
		markTaken: markRepositoryNameTaken,
	} = usePublishNameCheck({
		busyKind: "repository-name-check",
		check: isRepositoryNameAvailable,
		onTaken: setRepositoryNameTakenError,
		initialAvailable: initialRepositoryNameTaken ? false : undefined,
		initialArgs:
			!initialRepositoryNameTaken && !isGroupAsked && initialRepositoryName.trim()
				? [initialRepositoryName.trim()]
				: undefined,
	});

	const scheduleRepositoryNameCheck = (value: string, group?: string) => {
		const name = value.trim();
		if (name && (!isGroupAsked || group)) checkRepositoryName(name, group);
		else cancelRepositoryNameCheck();
	};

	const {
		start: checkCatalogTitle,
		cancel: cancelTitleCheck,
		showIndicator: showCatalogTitleIndicator,
		result: catalogTitleResult,
		markTaken: markCatalogTitleTaken,
		markFailed: markCatalogTitleCheckFailed,
	} = usePublishNameCheck({
		busyKind: "catalog-title-check",
		check: isCatalogTitleAvailable,
		onTaken: setTitleTakenError,
		initialAvailable: initialCatalogTitleAvailable,
		initialArgs:
			initialCatalogTitle.trim() && initialCatalogTitleAvailable === undefined
				? [initialCatalogTitle]
				: undefined,
	});

	const onOpenChange = useCallback(
		(open: boolean) => {
			setIsOpen(open);
			if (!open) onClose();
		},
		[onClose],
	);

	const isPublishDisabled =
		repositoryNameResult !== "available" ||
		(!!catalogTitleFieldValue.trim() && catalogTitleResult !== "available") ||
		(isGroupAsked && !groupFieldValue);
	const catalogTitleCheckFailed = catalogTitleResult === "failed";
	const repositoryNameCheckFailed = repositoryNameResult === "failed";

	const retryFailedChecks = () => {
		if (catalogTitleCheckFailed) checkCatalogTitle(catalogTitleFieldValue);
		if (repositoryNameCheckFailed) scheduleRepositoryNameCheck(repositoryNameFieldValue, groupFieldValue);
	};

	const handleSubmit = async ({ catalogTitle, repositoryName, group }: z.infer<typeof formSchema>) => {
		if (isPublishDisabled || isLoading) return;
		setIsLoading(true);
		try {
			const result = await connectStorage(catalogTitle, repositoryName, isGroupAsked ? group : undefined);
			if (!result) return;
			if (result.success === true) {
				onOpenChange(false);
				return;
			}

			switch (result.errorCode) {
				case "REPOSITORY_ALREADY_EXISTS":
					if (
						getValues("repositoryName").trim() === repositoryName &&
						(!isGroupAsked || getValues("group") === group)
					)
						markRepositoryNameTaken();
					break;
				case CATALOG_TITLE_ALREADY_EXISTS:
					if (getValues("catalogTitle") === catalogTitle) markCatalogTitleTaken();
					break;
				case CATALOG_TITLE_CHECK_FAILED:
					if (getValues("catalogTitle") === catalogTitle) markCatalogTitleCheckFailed();
					break;
				case "NO_DEFAULT_GROUP":
					setIsGroupAsked(true);
					break;
			}
		} finally {
			setIsLoading(false);
		}
	};

	const handleGroupChange = (group: string, onChange: (value: string) => void) => {
		onChange(group);
		const name = getValues("repositoryName");
		if (name.trim()) form.clearErrors("repositoryName");
		scheduleRepositoryNameCheck(name, group);
	};

	const handleCatalogTitleChange = (value: string, onChange: (value: string) => void) => {
		form.clearErrors("catalogTitle");
		onChange(value);
		if (value.trim()) checkCatalogTitle(value);
		else cancelTitleCheck();

		if (isRepositoryNameTouched) return;
		const name = getRepositoryNameByTitle(value);
		if (getValues("repositoryName") === name) return;
		form.clearErrors("repositoryName");
		form.setValue("repositoryName", name, { shouldDirty: true, shouldValidate: true });
		scheduleRepositoryNameCheck(name, getValues("group"));
	};

	const handleRepositoryNameChange = (value: string, onChange: (value: string) => void) => {
		setIsRepositoryNameTouched(true);
		form.clearErrors("repositoryName");
		onChange(value);
		scheduleRepositoryNameCheck(value, getValues("group"));
	};

	const checkingIndicator = <Loader aria-label={t("checking")} role="status" size="md" style={{ padding: 0 }} />;
	const nameCheckError = (
		<div className="flex items-center gap-2">
			<span className="min-w-0 break-words text-xs text-status-error" role="alert">
				{t("enterprise-cloud.forms.publish-new-catalog.name-check-failed")}
			</span>
			<Retry
				className="ml-auto shrink-0 whitespace-nowrap p-0 text-xs"
				iconClassName="h-3 w-3"
				onClick={retryFailedChecks}
				startIcon="rotate-ccw"
				type="button"
			>
				{t("retry")}
			</Retry>
		</div>
	);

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
											endIcon={showCatalogTitleIndicator ? checkingIndicator : undefined}
											onChange={(event) =>
												handleCatalogTitleChange(event.target.value, field.onChange)
											}
										/>
									)}
									description={
										catalogTitleCheckFailed && !repositoryNameCheckFailed
											? nameCheckError
											: undefined
									}
									name="catalogTitle"
									title={t("forms.catalog-edit-props.props.title.name")}
								/>
								<FormField
									control={({ field }) => (
										<Input
											{...field}
											endIcon={showRepositoryNameIndicator ? checkingIndicator : undefined}
											onChange={(event) =>
												handleRepositoryNameChange(event.target.value, field.onChange)
											}
										/>
									)}
									description={repositoryNameCheckFailed ? nameCheckError : undefined}
									name="repositoryName"
									required
									title={t("enterprise-cloud.forms.publish-new-catalog.repository-name")}
								/>
								{isGroupAsked && (
									<FormField
										control={({ field }) => (
											<ConnectFields
												onChange={({ path }) => handleGroupChange(path, field.onChange)}
												source={groupSource}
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
