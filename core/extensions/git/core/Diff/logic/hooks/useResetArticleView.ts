import ArticleViewService from "@core-ui/ContextServices/views/articleView/ArticleViewService";
import { useDiffStore, useDiffStoreApi } from "@core-ui/stores/DiffStore/DiffStore.provider";
import { useEffect, useRef } from "react";

export const useResetArticleView = () => {
	const prevDiff = useRef<boolean>(null);
	const store = useDiffStoreApi();
	const diffEnabled = useDiffStore((state) => !!state?.diff);

	useEffect(() => {
		const wasDiff = prevDiff.current;
		// Not the rendered value: the article this view replaced clears its diff in the same commit, after this render.
		const isDiff = store ? !!store.getState().diff : diffEnabled;

		if (wasDiff && !isDiff) {
			ArticleViewService.setDefaultView();
			ArticleViewService.useArticleDefaultStyles = true;
		}

		prevDiff.current = isDiff;
	}, [diffEnabled, store]);
};
