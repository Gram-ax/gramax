import { useGetApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { useEffect } from "react";
import { useAvailableCatalogsStore } from "./availableCatalogsStore";
import { useAvailableCatalogsContext } from "./useAvailableCatalogsContext";

/** Returns whether the available catalogs are still on their way, so the page can hold back what they may replace. */
export const useLoadAvailableCatalogs = (): boolean => {
	const contextKey = useAvailableCatalogsContext();
	const getApiUrlCreator = useGetApiUrlCreator();
	const load = useAvailableCatalogsStore((state) => state.load);
	const status = useAvailableCatalogsStore((state) => state.status);
	const loadedContext = useAvailableCatalogsStore((state) => state.contextKey);

	useEffect(() => {
		if (!contextKey) {
			useAvailableCatalogsStore.setState({ contextKey: undefined, status: "idle" });
			return;
		}
		void load(getApiUrlCreator(), { background: true, contextKey });
	}, [contextKey, load, getApiUrlCreator]);

	return Boolean(contextKey) && (loadedContext !== contextKey || status === "idle" || status === "loading");
};
