import type { GridSize } from "./gridSize";

export type FreeCell = { col: number; row: number; w: number; h: number };

type Placement = { col: number; row: number } & GridSize;

const isBefore = (a: { row: number; col: number }, b: { row: number; col: number }) =>
	a.row < b.row || (a.row === b.row && a.col < b.col);

/** CSS grid auto-placement with `grid-auto-flow: row`: the cursor only moves forward. */
export const placeItems = (sizes: GridSize[], cols: number): Placement[] => {
	const occupied = new Set<number>();
	const fits = (row: number, col: number, { w, h }: GridSize) => {
		if (col + w - 1 > cols) return false;
		for (let r = row; r < row + h; r++) {
			for (let c = col; c < col + w; c++) if (occupied.has(r * cols + c)) return false;
		}
		return true;
	};

	let row = 1;
	let col = 1;
	return sizes.map((size) => {
		const w = Math.min(size.w, cols);
		const item = { w, h: size.h };
		while (!fits(row, col, item)) {
			col++;
			if (col > cols) {
				col = 1;
				row++;
			}
		}
		for (let r = row; r < row + item.h; r++) {
			for (let c = col; c < col + w; c++) occupied.add(r * cols + c);
		}
		const placement = { row, col, ...item };
		col += w;
		return placement;
	});
};

/** Empty places before the start of the last item; adjacent ones of equal width are merged into one rectangle. */
export const findFreeCells = (sizes: GridSize[], cols: number): FreeCell[] => {
	if (sizes.length === 0) return [];
	const placements = placeItems(sizes, cols);
	const last = placements[placements.length - 1];
	const occupied = new Set<number>();
	for (const { row, col, w, h } of placements) {
		for (let r = row; r < row + h; r++) for (let c = col; c < col + w; c++) occupied.add(r * cols + c);
	}

	const runs: FreeCell[] = [];
	for (let row = 1; row <= last.row; row++) {
		let run: FreeCell | null = null;
		for (let col = 1; col <= cols; col++) {
			const free = !occupied.has(row * cols + col) && isBefore({ row, col }, last);
			if (free && run) run.w++;
			else if (free) {
				run = { col, row, w: 1, h: 1 };
				runs.push(run);
			} else run = null;
		}
	}

	const cells: FreeCell[] = [];
	for (const run of runs) {
		const above = cells.find((cell) => cell.col === run.col && cell.w === run.w && cell.row + cell.h === run.row);
		if (above) above.h++;
		else cells.push({ ...run });
	}
	return cells;
};
