import { useDismissableToast } from "@components/Atoms/DismissableToast";
import { refreshAvailableCatalogs } from "@components/HomePage/AvailableCatalogs/availableCatalogsStore";
import { useRouter } from "@core/Api/useRouter";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import { type SpecifyOrCreateApi, useApi } from "@core-ui/hooks/useApi";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import ErrorConfirmService from "@ext/errorHandlers/client/ErrorConfirmService";
import t from "@ext/localization/locale/translate";
import CloudApi from "@ext/static/logic/CloudApi";
import { Loader } from "@ui-kit/Loader";
import { useCallback, useRef } from "react";

const REMOVE_CATALOG_TOAST_TIMEOUT_MS = 3000;

export type UseDeleteCatalogProps = {
	name: string;
	onDeleted?: () => void;
};

export const useDeleteCloudCatalog = ({ onDeleted }: Omit<UseDeleteCatalogProps, "name">) => {
	const router = useRouter();

	const name = useCatalogPropsStore((state) => state.data?.name);
	const cloudServiceUrl = PageDataContextService.value.conf.cloudServiceUrl;

	const { dismiss, show } = useDismissableToast({
		title: t("catalog.delete.progress"),
		closeAction: false,
		focus: "medium",
		size: "sm",
	});

	return useCallback(async () => {
		try {
			show();
			const cloudApi = new CloudApi(cloudServiceUrl, (e) => ErrorConfirmService.notify(e));
			await cloudApi.deleteCatalog(name);
		} finally {
			dismiss.current?.();
		}
		void router.pushPath("/");
		location.reload();
		onDeleted?.();
	}, [name, cloudServiceUrl, dismiss, router, show, onDeleted]);
};

const useRemoveCatalogCall = (url: SpecifyOrCreateApi, onDeleted?: () => void, refreshAvailable = false) => {
	const apiUrlCreator = useApiUrlCreator();
	const toastDismissTimeout = useRef<ReturnType<typeof setTimeout>>(null);
	const { dismiss, show } = useDismissableToast({
		title: t("catalog.delete.progress"),
		closeAction: false,
		focus: "medium",
		size: "sm",
		status: "info",
		primaryAction: <Loader size="md" />,
	});

	const { call: removeCatalog } = useApi({
		url,
		onStart: () => {
			show();
			toastDismissTimeout.current = setTimeout(() => dismiss.current?.(), REMOVE_CATALOG_TOAST_TIMEOUT_MS);
		},
		onDone: async () => {
			if (refreshAvailable) await refreshAvailableCatalogs(apiUrlCreator);
			await onDeleted?.();
			await refreshPage();
		},
		onFinally: () => {
			if (toastDismissTimeout.current) clearTimeout(toastDismissTimeout.current);
			toastDismissTimeout.current = null;
			dismiss.current?.();
		},
	});

	return useCallback(() => removeCatalog(), [removeCatalog]);
};

export const useDeleteCatalog = ({ name, onDeleted }: UseDeleteCatalogProps) =>
	useRemoveCatalogCall((api) => api.removeCatalog(name), onDeleted);

export const useDeleteCatalogFromSpace = ({ name, repo, onDeleted }: UseDeleteCatalogProps & { repo?: string }) =>
	useRemoveCatalogCall((api) => api.removeCatalogFromSpace(name, repo), onDeleted, true);
