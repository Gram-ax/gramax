import { useArticleTabsStore } from "@ext/markdown/elements/tabs/logic/ArticleTabsStore";
import { useCallback, useState } from "react";

const useActiveTab = (key: string | null, visibleIndexes: number[]): [number, (idx: number) => void] => {
	const [localActive, setLocalActive] = useState(0);
	const storedActive = useArticleTabsStore((state) => (key === null ? undefined : state.active[key]));
	const storeSetActive = useArticleTabsStore((state) => state.setActive);

	const requested = key === null ? localActive : (storedActive ?? 0);
	const activeIdx = visibleIndexes.includes(requested) ? requested : (visibleIndexes[0] ?? 0);

	const setActive = useCallback(
		(idx: number) => {
			if (key === null) setLocalActive(idx);
			else storeSetActive(key, idx);
		},
		[key, storeSetActive],
	);

	return [activeIdx, setActive];
};

export default useActiveTab;
