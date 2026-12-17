const SHOW_BACK_MARGIN = 4;

interface HiddenHeaderActionsInput {
	titleWidth: number;
	/** The room the title must keep; past it the title fades and the actions stay. */
	titleMinWidth: number;
	actionWidths: number[];
	hiddenCount: number;
}

export const resolveHiddenHeaderActions = (input: HiddenHeaderActionsInput) => {
	const { titleWidth, titleMinWidth, actionWidths, hiddenCount } = input;
	const total = actionWidths.length;

	const freedBy = (count: number) => {
		let width = 0;
		for (let index = total - count; index < total; index++) width += actionWidths[index];
		return width;
	};

	const current = Math.min(hiddenCount, total);
	const titleWidthWithAllActions = titleWidth - freedBy(current);

	for (let count = 0; count < total; count++) {
		const margin = count < current ? SHOW_BACK_MARGIN : 0;
		if (titleWidthWithAllActions + freedBy(count) >= titleMinWidth + margin) return count;
	}

	return total;
};
