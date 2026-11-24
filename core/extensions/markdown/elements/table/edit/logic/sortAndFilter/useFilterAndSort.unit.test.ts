import saveSortAndFilter from "@ext/markdown/elements/table/edit/logic/sortAndFilter/saveSortAndFilter";
import { sortRows } from "@ext/markdown/elements/table/edit/logic/sortAndFilter/sortFilterUtils";
import useFilterAndSort from "@ext/markdown/elements/table/edit/logic/sortAndFilter/useFilterAndSort";
import { SortState, TableHeaderTypes } from "@ext/markdown/elements/table/edit/model/tableTypes";
import { act, renderHook } from "@testing-library/react";
import type { Editor } from "@tiptap/core";
import { type Node, Schema } from "@tiptap/pm/model";

jest.mock("@ext/markdown/elements/table/edit/logic/sortAndFilter/sortFilterUtils", () => ({
	...jest.requireActual("@ext/markdown/elements/table/edit/logic/sortAndFilter/sortFilterUtils"),
	sortRows: jest.fn(),
	restoreOrder: jest.fn(),
}));

jest.mock("@ext/markdown/elements/table/edit/logic/sortAndFilter/saveSortAndFilter", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker.
	__esModule: true,
	default: jest.fn(),
}));

const schema = new Schema({
	nodes: {
		doc: { content: "table+" },
		text: {},
		table: { content: "tableRow+", attrs: { header: { default: null }, sortingOrder: { default: [] } } },
		tableRow: { content: "tableCell+", attrs: { initialOrder: { default: null } } },
		tableCell: {
			content: "text*",
			attrs: {
				colspan: { default: 1 },
				rowspan: { default: 1 },
				filter: { default: null },
				sort: { default: null },
				aggregation: { default: null },
				align: { default: null },
			},
		},
	},
});

type CellSpec = { text: string; sort?: string; filter?: string[] };

const cell = ({ text, sort = null, filter = null }: CellSpec) =>
	schema.nodes.tableCell.create({ sort, filter }, schema.text(text));

const table = (rows: CellSpec[][], sortingOrder: number[] = []): Node =>
	schema.nodes.table.create(
		{ header: TableHeaderTypes.ROW, sortingOrder },
		rows.map((row) => schema.nodes.tableRow.create(null, row.map(cell))),
	);

const editor = {} as Editor;

describe("useFilterAndSort", () => {
	it("replaces the previous column's sorting and saves only the new column", () => {
		const node = table(
			[
				[
					{ text: "Name", sort: "asc" },
					{ text: "Status", filter: ["done"] },
				],
				[{ text: "b" }, { text: "open" }],
			],
			[0],
		);
		const { result } = renderHook(() => useFilterAndSort(node, editor, 0));

		act(() => result.current.onSortChange(1, SortState.DESC));

		expect(result.current.active).toEqual({ filter: { 1: ["done"] }, sort: { 1: "desc" }, sortingOrder: [1] });
		expect(saveSortAndFilter).toHaveBeenLastCalledWith(editor, 0, result.current.active);

		act(() => result.current.onSortChange(1, SortState.ASC));
		expect(result.current.active.sortingOrder).toEqual([1]);

		act(() => result.current.onSortChange(1, null));
		expect(result.current.active.sort).toEqual({});
		expect(result.current.active.sortingOrder).toEqual([]);
	});

	it("drops the previous article's sort and filter when the table node is replaced by another one with the same column count", () => {
		const sortedTable = table(
			[
				[
					{ text: "Name", sort: "asc" },
					{ text: "Status", filter: ["done"] },
				],
				[{ text: "b" }, { text: "done" }],
				[{ text: "a" }, { text: "open" }],
			],
			[0],
		);
		const plainTable = table([
			[{ text: "Title" }, { text: "Owner" }],
			[{ text: "x" }, { text: "y" }],
		]);

		const { result, rerender } = renderHook(({ node }) => useFilterAndSort(node, editor, 0), {
			initialProps: { node: sortedTable },
		});
		expect(result.current.active.sort).toEqual({ 0: "asc" });

		rerender({ node: plainTable });

		expect(result.current.active).toEqual({ filter: {}, sort: {}, sortingOrder: [] });
		expect(result.current.sorted).toBe(false);
	});

	it("keeps the state it has just set when the node only changes its content", () => {
		const header = [{ text: "Name", sort: "asc" }, { text: "Status" }];
		const before = table([header, [{ text: "a" }, { text: "b" }]], [0]);
		const after = table([header, [{ text: "a" }, { text: "bc" }]], [0]);

		const { result, rerender } = renderHook(({ node }) => useFilterAndSort(node, editor, 0), {
			initialProps: { node: before },
		});
		const active = result.current.active;

		rerender({ node: after });

		expect(result.current.active).toBe(active);
	});

	describe("a pending sort of the previous article", () => {
		const sortedTable = () =>
			table(
				[
					[{ text: "Name", sort: "asc" }, { text: "Status" }],
					[{ text: "b" }, { text: "done" }],
					[{ text: "a" }, { text: "open" }],
				],
				[0],
			);

		beforeEach(() => {
			jest.useFakeTimers();
			(sortRows as jest.Mock).mockClear();
		});

		afterEach(() => jest.useRealTimers());

		const openAfterSorted = (next: Node) => {
			const { rerender } = renderHook(({ node }) => useFilterAndSort(node, editor, 0), {
				initialProps: { node: sortedTable() },
			});
			jest.advanceTimersByTime(1000);
			(sortRows as jest.Mock).mockClear();

			rerender({ node: next });
			jest.advanceTimersByTime(1000);
		};

		it("does not reorder a sorted table of the next article by the previous sort", () => {
			openAfterSorted(
				table(
					[
						[{ text: "Title" }, { text: "Owner", sort: "desc" }],
						[{ text: "x" }, { text: "y" }],
					],
					[1],
				),
			);

			expect((sortRows as jest.Mock).mock.calls.map(([, sort]) => sort)).toEqual([{ 1: "desc" }]);
		});

		it("does not sort a filtered table of the next article at all", () => {
			openAfterSorted(
				table([
					[{ text: "Title" }, { text: "Owner", filter: ["y"] }],
					[{ text: "x" }, { text: "y" }],
				]),
			);

			expect(sortRows).not.toHaveBeenCalled();
		});
	});
});
