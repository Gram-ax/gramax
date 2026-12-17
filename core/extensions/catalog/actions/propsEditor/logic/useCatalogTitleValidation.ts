import { normalizeCatalogTitle } from "@core/FileStructue/Catalog/catalogTitle";
import FetchService from "@core-ui/ApiServices/FetchService";
import Method from "@core-ui/ApiServices/Types/Method";
import MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import { useBusyCheck } from "@core-ui/hooks/useBusyCheck";
import { useGetApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import t from "@ext/localization/locale/translate";
import { useCallback, useEffect, useRef } from "react";

export const CATALOG_TITLE_CHECK_FAILED_MESSAGE =
	"enterprise-cloud.forms.publish-new-catalog.catalog-title-check-failed";

type TitleCheck = {
	title: string;
	result: Promise<string | undefined>;
	resolve: (message?: string) => void;
};

export const useCatalogTitleValidation = () => {
	const getApiUrlCreator = useGetApiUrlCreator();
	const preview = useRef<TitleCheck | null>(null);

	const checkTitle = useCallback(
		(title: string, refresh?: boolean) =>
			FetchService.fetch<{ available: boolean | null }>(
				getApiUrlCreator().checkCatalogTitleAvailability(),
				JSON.stringify({ title: normalizeCatalogTitle(title), refresh }),
				MimeTypes.json,
				Method.POST,
				false,
			)
				.then(async (response) => (response.ok ? ((await response.json()).available ?? undefined) : undefined))
				.catch(() => undefined),
		[getApiUrlCreator],
	);

	const finishCheck = useCallback((message?: string) => {
		preview.current?.resolve(message);
	}, []);

	const finishTypingCheck = useCallback(
		async (isCurrent: () => boolean, title: string) => {
			const available = await checkTitle(title);
			if (isCurrent()) {
				finishCheck(available === false ? t("forms.catalog-edit-props.props.title.already-exists") : undefined);
				if (available === undefined) preview.current = null;
			}
		},
		[checkTitle, finishCheck],
	);
	const { start, cancel } = useBusyCheck({ busyKind: "catalog-title-check", check: finishTypingCheck });

	const cancelTitleCheck = useCallback(() => {
		cancel();
		finishCheck();
		preview.current = null;
	}, [cancel, finishCheck]);

	useEffect(() => cancelTitleCheck, [cancelTitleCheck]);

	const checkWhileTyping = useCallback(
		(title: string) => {
			if (preview.current?.title === title) return preview.current.result;
			// The resolver still awaits the previous check when a new keystroke supersedes it.
			finishCheck();
			let resolveCheck!: TitleCheck["resolve"];
			const result = new Promise<string | undefined>((resolve) => {
				resolveCheck = resolve;
			});
			preview.current = { title, result, resolve: resolveCheck };
			start(title);
			return result;
		},
		[finishCheck, start],
	);

	const checkBeforeSave = useCallback(
		async (title: string) => {
			const available = await checkTitle(title, true);
			if (available === false) return t("forms.catalog-edit-props.props.title.already-exists");
			if (available === undefined) return t(CATALOG_TITLE_CHECK_FAILED_MESSAGE);
		},
		[checkTitle],
	);

	return { checkWhileTyping, checkBeforeSave, cancelTitleCheck };
};
