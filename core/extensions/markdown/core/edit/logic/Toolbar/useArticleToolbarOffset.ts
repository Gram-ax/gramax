import { useEffect } from "react";
import { create } from "zustand";

export const useArticleToolbarOffsetStore = create<{ offset: number }>(() => ({ offset: 0 }));

const setOffset = (offset: number) => useArticleToolbarOffsetStore.setState({ offset });

// A custom property on the document root would restyle the whole page each time the toolbar remounts.
export const useArticleToolbarOffset = (toolbar: HTMLElement | null, bottom: number) => {
	useEffect(() => {
		if (!toolbar) return;

		const observer = new ResizeObserver(([entry]) => {
			const height = entry.borderBoxSize?.[0]?.blockSize ?? toolbar.offsetHeight;
			setOffset(height + bottom);
		});
		observer.observe(toolbar);

		return () => {
			observer.disconnect();
			setOffset(0);
		};
	}, [toolbar, bottom]);
};
