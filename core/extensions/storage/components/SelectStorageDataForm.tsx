import SpinnerLoader from "@components/Atoms/SpinnerLoader";
import FetchService from "@core-ui/ApiServices/FetchService";
import MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import SourceDataService from "@core-ui/ContextServices/SourceDataService";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { getEnterpriseSourceData } from "@ext/enterpriseCommon/logic/storage/getEnterpriseSourceData";
import { getStorageDataByForm } from "@ext/git/actions/Clone/logic/getStorageDataByForm";
import type GiteaSourceData from "@ext/git/actions/Source/Gitea/logic/GiteaSourceData";
import type GitHubSourceData from "@ext/git/actions/Source/GitHub/logic/GitHubSourceData";
import type GitlabSourceData from "@ext/git/actions/Source/GitLab/logic/GitlabSourceData";
import type GitVerseSourceData from "@ext/git/actions/Source/GitVerse/model/GitVerseSourceData.schema";
import type GitSourceData from "@ext/git/core/model/GitSourceData.schema";
import type GitStorageData from "@ext/git/core/model/GitStorageData";
import t from "@ext/localization/locale/translate";
import CreateStorage from "@ext/storage/components/CreateStorage";
import SourceOption from "@ext/storage/components/SourceOption";
import isGitSourceType from "@ext/storage/logic/SourceDataProvider/logic/isGitSourceType";
import {
	getSelectStorageFormSchema,
	type SelectFormSchemaType,
} from "@ext/storage/logic/SourceDataProvider/model/SelectSourceFormSchema";
import SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";
import getSourceDataByStorageName from "@ext/storage/logic/utils/getSourceDataByStorageName";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@ui-kit/Button";
import { DialogBody } from "@ui-kit/Dialog";
import { Form, FormField, FormFooter, FormHeader, FormStack } from "@ui-kit/Form";
import { MenuItem, MenuItemAction } from "@ui-kit/MenuItem";
import {
	Select,
	SelectContent,
	SelectGroup,
	SelectOption,
	SelectSeparator,
	SelectTrigger,
	SelectValue,
} from "@ui-kit/Select";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";
import { forwardRef, type ReactNode, useCallback, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import type SourceData from "../logic/SourceDataProvider/model/SourceData";
import getStorageNameByData from "../logic/utils/getStorageNameByData";
import { SelectRepoFromStorageFields } from "./SelectRepoFromStorageFields";

interface SelectStorageDataFormProps {
	mode?: "init" | "clone";
	title?: string;
	description?: string;
	selectedStorage?: string;
	onSubmit?: (data: GitStorageData) => Promise<boolean> | boolean | unknown;
	onClose?: () => void;
}

type GitSourceDatas = GitSourceData | GitlabSourceData | GitHubSourceData | GitVerseSourceData | GiteaSourceData;

const ADD_NEW_STORAGE = "add-new-storage";

export type SelectStorageDataFormData = SelectFormSchemaType;

const useEnterpriseSourceData = (filteredSourceDatas: GitSourceDatas[]) => {
	const gesUrl = PageDataContextService.value.conf.enterprise.gesUrl;
	const isEnterprise = !!gesUrl;

	const enterpriseSourceData = useMemo(
		() => (isEnterprise ? getEnterpriseSourceData(filteredSourceDatas, gesUrl) : null),
		[filteredSourceDatas, gesUrl, isEnterprise],
	);

	const enterpriseSourceKey = useMemo(
		() => (enterpriseSourceData ? getStorageNameByData(enterpriseSourceData) : undefined),
		[enterpriseSourceData],
	);
	const shouldDisableStorageSelect = isEnterprise && !!enterpriseSourceKey;

	return {
		isEnterprise,
		enterpriseSourceKey,
		shouldDisableStorageSelect,
	};
};

/**
 * Positions the "storage is unusable" tooltip over the storage select.
 *
 * `FormControl` renders whatever `control` returns through a Radix `Slot`, which clones the field's
 * `id` / `aria-describedby` / `aria-invalid` onto that single element. A plain positioning `div`
 * would swallow them, leaving the field's `<label htmlFor>` pointing at a `div` and the select with
 * no accessible name at all — so the wrapper re-forwards them onto the select trigger itself.
 */
const StorageSelectControl = forwardRef<
	HTMLElement,
	{ overlay?: ReactNode; children: (controlProps: object) => ReactNode }
>(({ overlay, children, ...slotProps }, ref) => (
	<div className="relative">
		{overlay}
		{children({ ...slotProps, ref })}
	</div>
));
StorageSelectControl.displayName = "StorageSelectControl";

const SelectStorageDataForm = (props: SelectStorageDataFormProps) => {
	const { onSubmit, selectedStorage, mode = "clone", onClose, ...formProps } = props;

	const sourceDatas = SourceDataService.value;
	const apiUrlCreator = useApiUrlCreator();

	const filteredSourceDatas = sourceDatas.filter((data) => isGitSourceType(data.sourceType)) as GitSourceDatas[];
	const { isEnterprise, enterpriseSourceKey, shouldDisableStorageSelect } =
		useEnterpriseSourceData(filteredSourceDatas);

	const [isCreateStorageOpen, setIsCreateStorageOpen] = useState(!filteredSourceDatas.length);
	const [invalidSourceData, setInvalidSourceData] = useState<GitSourceDatas>(null);
	const [isLoading, setIsLoading] = useState(false);

	const form = useForm<SelectFormSchemaType>({
		resolver: (values, context, options) => {
			const source = getSourceDataByStorageName(values.sourceKey, filteredSourceDatas);
			return zodResolver(getSelectStorageFormSchema(mode, source?.sourceType))(values, context, options);
		},
		defaultValues: {
			sourceKey: selectedStorage ?? enterpriseSourceKey,
		},
		mode: "onChange",
	});

	const { watch } = form;
	const sourceKey = watch("sourceKey");
	const sourceData: GitSourceDatas = useMemo(
		() => (sourceKey ? (getSourceDataByStorageName(sourceKey, filteredSourceDatas) as GitSourceDatas) : null),
		[sourceKey, filteredSourceDatas],
	);
	const isGitLabGroupSelection = mode === "init" && sourceData?.sourceType === SourceType.gitLab;
	const defaultDescription = shouldDisableStorageSelect
		? t("forms.clone-repo.enterprise-description")
		: t("forms.clone-repo.description");
	const formDescription =
		formProps.description ??
		(isGitLabGroupSelection ? t("forms.clone-repo.group-description") : defaultDescription);

	const formSubmit = (e) => {
		void form.handleSubmit(async (data) => {
			setIsLoading(true);
			const storageData = getStorageDataByForm(sourceData, data);
			await onSubmit?.(storageData as GitStorageData);
			setIsLoading(false);
		})(e);
	};

	// biome-ignore lint/correctness/useExhaustiveDependencies: update list of newSourceDatas
	const onSourceDataCreate = useCallback(
		async (data: SourceData) => {
			const url = apiUrlCreator.setSourceData();
			const res = await FetchService.fetch(url, JSON.stringify(data), MimeTypes.json);
			if (!res.ok) return;

			const storageKey = getStorageNameByData(data);
			const newSourceDatas = [...sourceDatas.filter((d) => getStorageNameByData(d) !== storageKey), data];
			SourceDataService.value = newSourceDatas;

			if (!data.isInvalid) form.setValue("sourceKey", storageKey);
		},
		[sourceDatas, form],
	);

	const onSourceClickEdit = (sourceData: GitSourceDatas) => {
		setInvalidSourceData({
			domain: sourceData.domain,
			token: sourceData.token,
			sourceType: sourceData.sourceType,
			userName: sourceData.userName,
			userEmail: sourceData.userEmail,
			isInvalid: sourceData?.token && sourceData.isInvalid,
		});
		setIsCreateStorageOpen(true);
	};

	return (
		<>
			<Form asChild {...form}>
				<form className="contents ui-kit" onSubmit={formSubmit}>
					<FormHeader
						description={formDescription}
						icon="git-pull-request"
						title={formProps.title ?? t("forms.clone-repo.name")}
					/>
					<DialogBody>
						<FormStack>
							<FormField
								control={({ field }) => (
									<StorageSelectControl
										overlay={
											shouldDisableStorageSelect &&
											sourceData?.isInvalid && (
												<Tooltip>
													<TooltipTrigger asChild>
														<span className="absolute inset-0 z-10" tabIndex={-1} />
													</TooltipTrigger>
													<TooltipContent>
														{t("forms.clone-repo.errors.connect")}
													</TooltipContent>
												</Tooltip>
											)
										}
									>
										{(controlProps) => (
											<Select
												{...field}
												disabled={shouldDisableStorageSelect}
												onValueChange={(val) => {
													if (val === ADD_NEW_STORAGE) setIsCreateStorageOpen(true);
													else if (val) field.onChange(val);
												}}
											>
												<SelectTrigger {...controlProps}>
													<SelectValue
														placeholder={t("forms.clone-repo.props.storage.placeholder")}
													/>
												</SelectTrigger>
												<SelectContent>
													<SelectGroup>
														{filteredSourceDatas.map((d) => {
															const storageKey = getStorageNameByData(d);
															return (
																<SourceOption
																	key={storageKey}
																	onDelete={
																		isEnterprise
																			? undefined
																			: () => {
																					if (sourceKey === storageKey)
																						form.reset();
																				}
																	}
																	onEdit={
																		isEnterprise
																			? undefined
																			: () => {
																					onSourceClickEdit(d);
																				}
																	}
																	onInvalid={() => {
																		onSourceClickEdit(d);
																	}}
																	source={d}
																	storageKey={storageKey}
																/>
															);
														})}
													</SelectGroup>
													{!isEnterprise && filteredSourceDatas.length > 0 && (
														<SelectSeparator />
													)}
													{!isEnterprise && (
														<SelectOption asChild value={ADD_NEW_STORAGE}>
															<MenuItem>
																<MenuItemAction icon="plus" text={t("add-storage")} />
															</MenuItem>
														</SelectOption>
													)}
												</SelectContent>
											</Select>
										)}
									</StorageSelectControl>
								)}
								name="sourceKey"
								title={t("forms.clone-repo.props.storage.name")}
							/>
							{sourceKey && (
								<SelectRepoFromStorageFields form={form} mode={mode} sourceData={sourceData} />
							)}
						</FormStack>
					</DialogBody>
					<FormFooter
						primaryButton={
							<Button disabled={isLoading}>
								{isLoading && <SpinnerLoader height={16} width={16} />}
								{(!isLoading && (mode === "init" ? t("add") : t("load"))) ||
									(isLoading && t("loading"))}
							</Button>
						}
					/>
				</form>
			</Form>
			{isCreateStorageOpen && (
				<CreateStorage
					data={invalidSourceData}
					isOpen={isCreateStorageOpen}
					isReadonly={invalidSourceData?.isInvalid}
					onClose={() => {
						setInvalidSourceData(null);
						onClose?.();
					}}
					onSubmit={onSourceDataCreate}
					setIsOpen={setIsCreateStorageOpen}
					sourceType={invalidSourceData?.sourceType}
					title={invalidSourceData ? t("forms.add-storage.name3") : t("forms.add-storage.name2")}
				/>
			)}
		</>
	);
};

export default SelectStorageDataForm;
