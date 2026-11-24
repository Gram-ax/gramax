import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import { createStore } from "zustand/vanilla";

export type ApiUrlCreatorStore = {
	creator: ApiUrlCreator;
};

export const createApiUrlCreatorStore = (creator: ApiUrlCreator) => {
	return createStore<ApiUrlCreatorStore>()(() => ({ creator }));
};

export type ApiUrlCreatorStoreApi = ReturnType<typeof createApiUrlCreatorStore>;
