import { NEW_ARTICLE_REGEX } from "@app/config/const";
import type { ClientArticleProps } from "@core/SitePresenter/SitePresenter";
import { uniqueName } from "@core/utils/uniqueName";
import FetchService from "@core-ui/ApiServices/FetchService";
import useWatch from "@core-ui/hooks/useWatch";
import { transliterate } from "@core-ui/languageConverter/transliterate";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import {
	createPropsEditorFormSchema,
	type PropsEditorFormValues,
} from "@ext/item/actions/propsEditor/logic/propsEditorFormSchema";
import t from "@ext/localization/locale/translate";
import type { ItemLink } from "@ext/navigation/NavigationLinks";
import { zodResolver } from "@hookform/resolvers/zod";
import { type BaseSyntheticEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { type FieldErrors, useForm } from "react-hook-form";

interface UsePropsEditorFormParams {
	item: ClientArticleProps;
	itemLink: ItemLink;
	submit: (data: PropsEditorFormValues) => Promise<void>;
	onInvalid: (errors: FieldErrors<PropsEditorFormValues>) => void;
}

const aliasPath = (alias: ClientArticleProps["aliases"][number]) => (typeof alias === "string" ? alias : alias.path);

export const usePropsEditorForm = ({ item, itemLink, submit, onInvalid }: UsePropsEditorFormParams) => {
	const apiUrlCreator = useApiUrlCreator();
	const isUrlLocked = useCatalogPropsStore((state) => !!state.data?.behavior.lockedArticleUrl);
	const [isSaving, setIsSaving] = useState(false);

	const brotherFileNames = useRef<string[]>([]);
	const takenAliases = useRef<string[]>([]);
	const ownAliases = useRef<Set<string>>(new Set((item.aliases ?? []).map(aliasPath)));

	const formSchema = useMemo(() => createPropsEditorFormSchema(brotherFileNames, takenAliases, ownAliases), []);

	const form = useForm<PropsEditorFormValues>({
		resolver: zodResolver(formSchema),
		defaultValues: {
			title: item.title === t("article.no-name") ? "" : item.title,
			description: item.description ?? "",
			fileName: item.fileName,
			quiz: item.quiz ?? undefined,
			expanded: item.expanded ?? true,
			searchPhrases: item.searchPhrases ?? [],
			aliases: (item.aliases ?? []).map(aliasPath),
		},
		mode: "onChange",
	});

	const itemPath = itemLink.ref.path;

	useWatch(() => {
		if (!itemPath) return;
		void FetchService.fetch(apiUrlCreator.getArticleBrotherFileNames(itemPath)).then(async (response) => {
			if (response.ok) brotherFileNames.current = (await response.json()) as string[];
		});
		void FetchService.fetch(apiUrlCreator.getArticleTakenAliases(itemPath)).then(async (response) => {
			if (response.ok) takenAliases.current = (await response.json()) as string[];
		});
	}, [itemPath]);

	const title = form.watch("title");

	// biome-ignore lint/correctness/useExhaustiveDependencies: derives the url only from a title change
	useEffect(() => {
		if (!title || isUrlLocked) return;
		if (!NEW_ARTICLE_REGEX.test(item.fileName)) return;
		if (!form.formState.dirtyFields.fileName) return;

		const newFileName = uniqueName(transliterate(title, { kebab: true, maxLength: 50 }), brotherFileNames.current);
		form.setValue("fileName", newFileName, { shouldValidate: true, shouldDirty: true });
	}, [title]);

	const onSubmit = useCallback(
		(e?: BaseSyntheticEvent) => {
			void form.handleSubmit(async (data) => {
				setIsSaving(true);
				try {
					await submit(data);
				} finally {
					setIsSaving(false);
				}
			}, onInvalid)(e);
		},
		[form, submit, onInvalid],
	);

	return { form, onSubmit, isSaving };
};
