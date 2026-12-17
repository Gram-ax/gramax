import type { HomeStatus } from "@components/HomePage/TopMenu/homeStatus";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import t from "@ext/localization/locale/translate";
import { useAvailableCatalogsStore } from "./availableCatalogsStore";
import { useAvailableCatalogsContext } from "./useAvailableCatalogsContext";

export const useAvailableCatalogsStatus = (): HomeStatus | null => {
	const status = useAvailableCatalogsStore((state) => state.status);
	const loadedContext = useAvailableCatalogsStore((state) => state.contextKey);
	const contextKey = useAvailableCatalogsContext();
	const load = useAvailableCatalogsStore((state) => state.load);
	// A context read: here, before the early returns. Inside `retry.run` it runs in a click handler and React throws.
	const apiUrlCreator = useApiUrlCreator();

	if (!contextKey || loadedContext !== contextKey) return null;
	if (status === "loading") return { kind: "loading", title: t("catalog.available-error.loading") };
	if (status !== "error") return null;
	return {
		kind: "error",
		title: t("catalog.available-error.title"),
		retry: { label: t("catalog.available-error.retry"), run: () => void load(apiUrlCreator, { contextKey }) },
	};
};
