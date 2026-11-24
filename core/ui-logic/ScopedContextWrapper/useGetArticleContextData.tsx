import { useRouter } from "@core/Api/useRouter";
import type { ClientArticleProps, ClientCatalogProps } from "@core/SitePresenter/SitePresenter";
import type { ArticlePageData } from "@core/SitePresenter/types/ArticlePage";
import ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import FetchService from "@core-ui/ApiServices/FetchService";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import ErrorConfirmService from "@ext/errorHandlers/client/ErrorConfirmService";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import ErrorCode from "@ext/errorHandlers/model/ErrorCode";
import type { TreeReadScope } from "@ext/git/core/GitCommands/model/GitCommandsModel";
import { useEffect, useRef, useState } from "react";

type UseGetArticleContextDataProps = {
	articlePath: string;
	catalogName: string;
	scope?: TreeReadScope;
};

const useGetArticleContextData = (props: UseGetArticleContextDataProps) => {
	const { articlePath, catalogName, scope } = props;
	const apiUrlCreatorService = useApiUrlCreator();

	const [articleProps, setArticleProps] = useState<ClientArticleProps>(null);
	const [catalogProps, setCatalogProps] = useState<ClientCatalogProps>(null);
	const [apiUrlCreator, setApiUrlCreator] = useState<ApiUrlCreator>(null);
	const [loadFailed, setLoadFailed] = useState(false);
	const basePath = useRouter().basePath;

	const isLoading = !articleProps || !catalogProps || !apiUrlCreator;

	// The scope object is rebuilt on every parent render, so depending on its identity refetched the
	// context constantly and let responses overtake each other. Depend on its value instead.
	const scopeKey = JSON.stringify(scope ?? null);
	const scopeRef = useRef(scope);
	scopeRef.current = scope;

	// biome-ignore lint/correctness/useExhaustiveDependencies: scope is read through the ref, by value
	useEffect(() => {
		if (!catalogName || !articlePath) return;

		// Consumers read articleProps/apiUrlCreator to decide where a save goes, so serving the
		// previous article's values while the new one loads would point a write at the wrong file.
		// Drop them first: isLoading turns true and ArticleContextWrapper renders its loader.
		setArticleProps(null);
		setCatalogProps(null);
		setApiUrlCreator(null);
		setLoadFailed(false);

		let cancelled = false;

		const fetchData = async () => {
			const url = apiUrlCreatorService.getScopedPageDataByArticleData(articlePath, catalogName, scopeRef.current);

			const res = await FetchService.fetch<ArticlePageData>(url, undefined, undefined, undefined, false);
			if (cancelled) return;

			const data = res.ok ? await res.json() : null;
			// A slower response for a previous article must never land on the current one.
			if (cancelled) return;
			if (!data?.articleProps || !data.catalogProps) {
				setLoadFailed(true);
				return;
			}

			setArticleProps(data?.articleProps);
			setCatalogProps(data?.catalogProps);
			setApiUrlCreator(new ApiUrlCreator(basePath, data.catalogProps?.name, data.articleProps?.ref?.path));
		};

		void fetchData().catch((error) => {
			if (!cancelled)
				ErrorConfirmService.notify(new DefaultError(null, error, { errorCode: ErrorCode.CommandFailed }));
		});

		return () => {
			cancelled = true;
		};
	}, [articlePath, catalogName, scopeKey, basePath]);

	return { articleProps, catalogProps, apiUrlCreator, isLoading, loadFailed };
};

export default useGetArticleContextData;
