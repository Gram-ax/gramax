import { useRouter } from "@core/Api/useRouter";
import { useGetApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import FragmentService from "@ext/markdown/elements/fragment/edit/components/Tab/FragmentService";
import { OPEN_FRAGMENT_QUERY } from "@ext/markdown/elements/fragment/logic/openFragmentQuery";
import { useEffect } from "react";

export const OpenFragmentFromQuery = () => {
	const router = useRouter();
	const getApiUrlCreator = useGetApiUrlCreator();
	const id = router.query?.[OPEN_FRAGMENT_QUERY];

	useEffect(() => {
		if (!id) return;
		const { [OPEN_FRAGMENT_QUERY]: _, ...query } = router.query;
		router.pushQuery(query);
		void FragmentService.openFetchedItem(getApiUrlCreator(), id);
	}, [id, router, getApiUrlCreator]);

	return null;
};
