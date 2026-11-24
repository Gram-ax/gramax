import type { OperationKind, OperationState } from "@core/Operations/Operation";
import ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import { useCallback, useSyncExternalStore } from "react";
import OperationsStore from "./OperationsStore";

const stores = new Map<string, OperationsStore>();

// `useApiUrlCreator()` is rebuilt on every article change; the watch stream depends on the base path alone.
const windowStore = (basePath: string): OperationsStore => {
	const existing = stores.get(basePath);
	if (existing) return existing;
	const store = new OperationsStore(new ApiUrlCreator(basePath));
	stores.set(basePath, store);
	return store;
};

const noOperation = (): null => null;
const neverChanges = () => () => undefined;

export const useOperationsStore = (): OperationsStore => windowStore(PageDataContextService.value.conf.basePath);

/** With no subject nothing is watched, and the stream of operations is not opened for this hook. */
const useOperation = (kind: OperationKind, subject: string | null): OperationState | null => {
	const store = useOperationsStore();
	const getOperation = useCallback(
		() => (subject === null ? null : store.find(kind, subject)),
		[store, kind, subject],
	);

	return useSyncExternalStore(subject === null ? neverChanges : store.subscribe, getOperation, noOperation);
};

export default useOperation;
