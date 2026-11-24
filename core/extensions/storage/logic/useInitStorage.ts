import { useRouter } from "@core/Api/useRouter";
import FetchService from "@core-ui/ApiServices/FetchService";
import MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import type GitStorageData from "@ext/git/core/model/GitStorageData";
import { getInitStorageData } from "@ext/storage/logic/getInitStorageData";

/** `storage/init` rewrites the open catalog's remote, fetch refspec included, and returns its new pathname. */
const useInitStorage = () => {
	const catalogName = useCatalogPropsStore((state) => state.data?.name);
	const apiUrlCreator = useApiUrlCreator();
	const router = useRouter();

	return async (data: GitStorageData) => {
		const newData = getInitStorageData(data, catalogName);

		const res = await FetchService.fetch(apiUrlCreator.initStorage(), JSON.stringify(newData), MimeTypes.json);
		if (res.ok) void router.pushPath(await res.text());
		return res.ok;
	};
};

export default useInitStorage;
