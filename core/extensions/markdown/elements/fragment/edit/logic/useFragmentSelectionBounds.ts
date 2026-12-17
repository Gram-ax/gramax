import { type RefObject, useLayoutEffect } from "react";

const useFragmentSelectionBounds = (ref: RefObject<HTMLElement>, selected: boolean, content: unknown) => {
	useLayoutEffect(() => {
		if (!selected || !content) return;
		const fragment = ref.current?.querySelector<HTMLElement>('[data-component="fragment"]');
		if (!fragment) return;

		let frame: number | null = null;
		const measure = () => {
			const rect = fragment.getBoundingClientRect();
			const wideRects = Array.from(fragment.querySelectorAll(".width-wrapper"), (element) =>
				element.getBoundingClientRect(),
			);
			const left = Math.min(rect.left, ...wideRects.map((rect) => rect.left));
			const right = Math.max(rect.right, ...wideRects.map((rect) => rect.right));
			const leftOffset = `${left - rect.left}px`;
			const rightOffset = `${rect.right - right}px`;
			if (fragment.style.getPropertyValue("--fragment-selection-left") !== leftOffset)
				fragment.style.setProperty("--fragment-selection-left", leftOffset);
			if (fragment.style.getPropertyValue("--fragment-selection-right") !== rightOffset)
				fragment.style.setProperty("--fragment-selection-right", rightOffset);
		};
		const scheduleMeasure = () => {
			if (frame !== null) return;
			frame = requestAnimationFrame(() => {
				frame = null;
				measure();
			});
		};
		const observer = new ResizeObserver(scheduleMeasure);
		observer.observe(fragment);
		for (const element of fragment.querySelectorAll(".width-wrapper-container, .width-wrapper"))
			observer.observe(element);
		measure();

		return () => {
			observer.disconnect();
			if (frame !== null) cancelAnimationFrame(frame);
			fragment.style.removeProperty("--fragment-selection-left");
			fragment.style.removeProperty("--fragment-selection-right");
		};
	}, [ref, selected, content]);
};

export default useFragmentSelectionBounds;
