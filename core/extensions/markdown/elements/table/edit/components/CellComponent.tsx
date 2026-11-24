import tablePropsStore from "@ext/markdown/elements/table/edit/logic/tablePropsStore";
import useNodeViewPosition from "@ext/markdown/elements/table/edit/logic/useNodeViewPosition";
import { isEmptyCell } from "@ext/markdown/elements/table/edit/logic/utils";
import type { SortState } from "@ext/markdown/elements/table/edit/model/tableTypes";
import FilterAndSortButton from "@ext/markdown/elements/table/render/components/FilterAndSortButton";
import type { Editor } from "@tiptap/core";
import { NodeViewContent, type NodeViewProps, NodeViewWrapper } from "@tiptap/react";
import { useCallback, useMemo } from "react";

interface FilterAndSortButtonWrapperProps {
	editor: Editor;
	tablePos: number;
	cellIndex: number;
	isEmpty: boolean;
}

const FilterAndSortButtonWrapper = ({ editor, tablePos, cellIndex, isEmpty }: FilterAndSortButtonWrapperProps) => {
	const { columnsValues, onFilterChange, active, canSort, onSortChange } =
		tablePropsStore.useFilterAndSortProps(editor, tablePos) || {};
	const handleFilterChange = useCallback(
		(excluded: string[]) => onFilterChange?.(cellIndex, excluded),
		[cellIndex, onFilterChange],
	);
	const handleSortChange = useCallback(
		(sortState: SortState) => onSortChange?.(cellIndex, sortState),
		[cellIndex, onSortChange],
	);

	if (!columnsValues) return null;

	// An empty header cell keeps no button: in a narrow column it would cover the cell and take the click meant for the cursor
	const filtered = active.filter[cellIndex]?.length || active.sort[cellIndex];
	if (isEmpty && !filtered) return null;

	return (
		<FilterAndSortButton
			canSort={canSort}
			columnValues={columnsValues[cellIndex]}
			filteredValues={active.filter[cellIndex] || []}
			handleFilterChange={handleFilterChange}
			handleSortChange={handleSortChange}
			sort={active.sort[cellIndex]}
		/>
	);
};

const CellComponent = ({ getPos, view, node, editor }: NodeViewProps) => {
	const cellPos = getPos();
	const resolvedPos = useMemo(() => view.state.doc.resolve(cellPos), [view, cellPos]);

	const cellIndex = resolvedPos.index(resolvedPos.depth);
	const tablePos = resolvedPos.before(resolvedPos.depth - 1);

	// Only the first row shows the filter/sort button, so only its cells follow a moving position:
	// a subscription in every cell would re-render all cells below on each keystroke above them.
	// The row index is read from the position at hand, so the check itself subscribes to nothing.
	const isFirstRow = resolvedPos.index(resolvedPos.depth - 1) === 0;
	useNodeViewPosition(editor, getPos, isFirstRow);

	return (
		<NodeViewWrapper>
			<NodeViewContent />
			<FilterAndSortButtonWrapper
				cellIndex={cellIndex}
				editor={editor}
				isEmpty={isEmptyCell(node)}
				tablePos={tablePos}
			/>
		</NodeViewWrapper>
	);
};

export default CellComponent;
