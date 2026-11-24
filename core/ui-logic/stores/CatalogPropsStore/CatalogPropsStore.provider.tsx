import type { ClientCatalogProps } from "@core/SitePresenter/SitePresenter";
import { type CatalogPropsStore, createCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore";
import assert from "assert";
import { createContext, type ReactNode, useContext, useEffect, useRef } from "react";
import { shallow } from "zustand/shallow";
import { useStoreWithEqualityFn } from "zustand/traditional";

type CatalogStoreApi = ReturnType<typeof createCatalogPropsStore>;

const CatalogStoreContext = createContext<CatalogStoreApi | undefined>(undefined);

interface CatalogStoreProviderProps {
	children: ReactNode;
	data: ClientCatalogProps;
}

export const CatalogStoreProvider = ({ children, data }: CatalogStoreProviderProps) => {
	const storeRef = useRef<CatalogStoreApi>(null);
	if (storeRef.current === null) {
		storeRef.current = createCatalogPropsStore({ data });
	}

	useEffect(() => {
		storeRef.current?.setState({ data });
	}, [data]);

	return <CatalogStoreContext.Provider value={storeRef.current}>{children}</CatalogStoreContext.Provider>;
};

/** For handlers that must read the catalog as it is when they run, not as it was at render. */
export const useCatalogPropsStoreApi = (): CatalogStoreApi => {
	const catalogStoreContext = useContext(CatalogStoreContext);
	assert(catalogStoreContext, "useCatalogPropsStoreApi must be used inside CatalogStoreProvider");
	return catalogStoreContext;
};

export const useCatalogPropsStore = <T,>(
	selector: (store: CatalogPropsStore) => T,
	equalityFn?: ((a: T, b: T) => boolean) | "shallow",
): T => {
	const catalogStoreContext = useContext(CatalogStoreContext);

	if (!catalogStoreContext) {
		// Made for compatibility with the previous version of the context, which was called outside its context
		// Ideally, this should be investigated and fixed
		return selector({ data: undefined } as CatalogPropsStore);
	}

	const actualEqualityFn = equalityFn === "shallow" ? shallow : equalityFn;

	return useStoreWithEqualityFn(catalogStoreContext, selector, actualEqualityFn);
};
