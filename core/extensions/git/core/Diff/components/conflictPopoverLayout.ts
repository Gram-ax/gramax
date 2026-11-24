export type ConflictPopoverLayout = {
	alignOffset: number;
	width: number;
};

export const getConflictPopoverLayout = (
	articleElement: Pick<HTMLElement, "getBoundingClientRect">,
	triggerElement: Pick<HTMLElement, "getBoundingClientRect">,
): ConflictPopoverLayout => {
	const articleRect = articleElement.getBoundingClientRect();
	const triggerRect = triggerElement.getBoundingClientRect();

	return {
		alignOffset: articleRect.left - triggerRect.left,
		width: articleRect.width,
	};
};
