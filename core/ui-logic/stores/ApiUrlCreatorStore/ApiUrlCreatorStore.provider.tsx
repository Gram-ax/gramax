import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import useWatch from "@core-ui/hooks/useWatch";
import {
	type ApiUrlCreatorStore,
	type ApiUrlCreatorStoreApi,
	createApiUrlCreatorStore,
} from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore";
import { createContext, type ReactNode, useCallback, useContext, useRef } from "react";
import { useStore } from "zustand";

const ApiUrlCreatorStoreContext = createContext<ApiUrlCreatorStoreApi>(createApiUrlCreatorStore(undefined));

interface ApiUrlCreatorStoreProviderProps {
	children: ReactNode;
	value: ApiUrlCreator;
}

export const ApiUrlCreatorStoreProvider = ({ children, value }: ApiUrlCreatorStoreProviderProps) => {
	const storeRef = useRef<ApiUrlCreatorStoreApi>(null);

	if (storeRef.current === null) {
		storeRef.current = createApiUrlCreatorStore(value);
	}

	useWatch(() => {
		storeRef.current.setState({ creator: value });
	}, [value]);

	return <ApiUrlCreatorStoreContext.Provider value={storeRef.current}>{children}</ApiUrlCreatorStoreContext.Provider>;
};

const selectCreator = (store: ApiUrlCreatorStore) => store.creator;

export const useApiUrlCreator = (): ApiUrlCreator => {
	return useStore(useContext(ApiUrlCreatorStoreContext), selectCreator);
};

export const useGetApiUrlCreator = (): (() => ApiUrlCreator) => {
	const store = useContext(ApiUrlCreatorStoreContext);
	return useCallback(() => store.getState().creator, [store]);
};
