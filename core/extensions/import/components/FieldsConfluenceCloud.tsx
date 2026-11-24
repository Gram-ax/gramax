import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import type ConfluenceAPI from "@ext/confluence/core/api/model/ConfluenceAPI";
import type ConfluenceSourceData from "@ext/confluence/core/model/ConfluenceSourceData";
import { makeSourceApi } from "@ext/git/actions/Source/makeSourceApi";
import type { ImportModalFormSchema } from "@ext/import/model/ImportModalFormSchema";
import t from "@ext/localization/locale/translate";
import SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";
import { AsyncSearchSelect, type AsyncSearchSelectOption } from "@ui-kit/AsyncSearchSelect";
import { FormField } from "@ui-kit/Form";
import { useCache } from "@ui-kit/MultiSelect/utils/useCache";
import { useMemo } from "react";
import type { UseFormReturn } from "react-hook-form";

interface FieldsConfluenceCloudProps {
	sourceData: ConfluenceSourceData;
	form: UseFormReturn<ImportModalFormSchema>;
}

type FieldsConfluenceCloudValue = {
	label: string;
	value: string;
	displayName: string;
};

const addKeysToRepeatedNames = (options: (FieldsConfluenceCloudValue & { spaceKey: string })[]) => {
	const usedLabels = new Set<string>();
	const repeatedNames = new Set<string>();
	for (const option of options) {
		const name = option.label.trim();
		if (usedLabels.has(name)) repeatedNames.add(name);
		usedLabels.add(name);
	}

	// AsyncSearchSelect uses the label to resolve the clicked option.
	return options.map(({ spaceKey, ...option }) => {
		const name = option.label.trim();
		if (!repeatedNames.has(name)) return option;

		const labelWithKey = `${name} (${spaceKey})`;
		let label = labelWithKey;
		for (let suffix = 2; usedLabels.has(label); suffix++) {
			label = `${labelWithKey} ${suffix}`;
		}
		usedLabels.add(label);
		return { ...option, label };
	});
};

const FieldsConfluenceCloud = ({ sourceData }: FieldsConfluenceCloudProps) => {
	const pageProps = PageDataContextService.value;
	const api = useMemo(
		() => makeSourceApi(sourceData, pageProps.settings?.services?.auth?.endpoint) as ConfluenceAPI,
		[sourceData],
	);

	const { loadOptions: loadSpaceOptions } = useCache(async (params) => {
		const spaces = await api.getSpaces({
			type: "space",
			title: params.searchQuery.length > 0 ? params.searchQuery : undefined,
			orderBy: "lastModified",
			sortDirection: "desc",
		});

		return spaces.map((space) => ({
			value: space.id,
			label: space.name,
			displayName: space.name,
			spaceKey: sourceData.sourceType === SourceType.confluenceServer ? space.id : space.key,
		}));
	});

	const loadOptions = async (params: Parameters<typeof loadSpaceOptions>[0]) => {
		const result = await loadSpaceOptions(params);
		return { ...result, options: addKeysToRepeatedNames(result.options) };
	};

	return (
		<>
			<FormField
				control={({ field }) => (
					<AsyncSearchSelect
						{...field}
						loadOptions={loadOptions}
						onChange={(option: AsyncSearchSelectOption<FieldsConfluenceCloudValue>) => {
							field.onChange(option);
						}}
						placeholder={t("choose-space")}
					/>
				)}
				name="space"
				title={t("space")}
			/>
		</>
	);
};

export default FieldsConfluenceCloud;
