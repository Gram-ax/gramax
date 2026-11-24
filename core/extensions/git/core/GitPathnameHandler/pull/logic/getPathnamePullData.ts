import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import FetchService from "@core-ui/ApiServices/FetchService";

/** `null` when the repository could not be asked: no network, no access. */
const getPathnamePullData = async (
	apiUrlCreator: ApiUrlCreator,
): Promise<{ haveToPull: boolean; canPull: boolean } | null> => {
	let res = await FetchService.fetch<boolean>(apiUrlCreator.getStorageHaveToPull());
	if (!res.ok) return null;

	const haveToPull = await res.json();
	if (!haveToPull) return { haveToPull, canPull: false };

	res = await FetchService.fetch<boolean>(apiUrlCreator.getStorageCanPull());
	if (!res.ok) return { haveToPull, canPull: false };

	const canPull = await res.json();
	return { haveToPull, canPull };
};

export default getPathnamePullData;
