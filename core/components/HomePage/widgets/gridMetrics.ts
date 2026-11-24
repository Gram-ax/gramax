export interface GridMetrics {
	cols: number;
	colWidth: number;
	rowHeight: number;
	gap: number;
}

export const readGridMetrics = (grid: HTMLElement): GridMetrics => {
	const styles = getComputedStyle(grid);
	const cols = styles.gridTemplateColumns.split(" ").length;
	const gap = Number.parseFloat(styles.columnGap) || 0;
	return {
		cols,
		gap,
		colWidth: (grid.clientWidth - gap * (cols - 1)) / cols,
		rowHeight: Number.parseFloat(styles.gridAutoRows) || 1,
	};
};
