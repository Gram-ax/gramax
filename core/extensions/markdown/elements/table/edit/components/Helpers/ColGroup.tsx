import parsePixels from "@core-ui/utils/parsePixels";
import { FIXED_COLUMN_ATTRIBUTE } from "@ext/markdown/elements/table/edit/components/Helpers/consts";
import type { Node } from "@tiptap/pm/model";
import { memo, useLayoutEffect, useMemo, useRef } from "react";

interface ColGroupProps {
	content?: Node;
	init?: {
		colCount?: number;
		colInfo?: ColInfo[];
	};
}

export interface ColInfo {
	colspan: number;
	colwidth?: (number | string)[];
}

const TABLE_WIDTH_PROPERTY = "--table-width";

const getColInfo = (colCount?: number) => {
	const colInfo: ColInfo[] = [];
	for (let index = 0; index < colCount; index++) {
		colInfo.push({ colspan: 1 });
	}
	return colInfo;
};

const getColInfoFromNode = (content: Node): ColInfo[] => {
	const cols = [];
	for (let i = 0; i < content.childCount; i++) {
		const cell = content.child(i);
		cols.push({
			colspan: cell.attrs.colspan || 1,
			colwidth: cell.attrs.colwidth || null,
		});
	}

	return cols;
};

// A column without a width of its own gets an empty <col>: the browser lays it out by its content.
const ColGroup = ({ content, init }: ColGroupProps) => {
	const colgroupRef = useRef<HTMLTableColElement>(null);

	const colInfo = useMemo(() => {
		if (content) return getColInfoFromNode(content);
		if (init?.colInfo?.length) return init.colInfo;
		return getColInfo(init?.colCount);
	}, [content, init?.colInfo, init?.colCount]);

	const widths = useMemo(() => {
		const widths: (number | string)[] = [];

		colInfo.forEach((col) => {
			for (let j = 0; j < col.colspan; j++) widths.push(col.colwidth?.[j] || null);
		});

		return widths;
	}, [colInfo]);

	const toCss = (width: number | string) => (typeof width === "number" ? `${width}px` : width);

	// Safari doesn't recalculate the intrinsic width of a table when its columns change after the first
	// layout. A table whose every column has a width is sized by their sum, which lays it out the same in
	// every browser. Columns are written both by this component and by the resizer, so the sum is read
	// from the dom.
	useLayoutEffect(() => {
		const colgroup = colgroupRef.current;
		const table = colgroup?.parentElement;
		if (!table) return;

		const getTableWidth = () => {
			let total = 0;

			for (const col of Array.from(colgroup.children) as HTMLElement[]) {
				const width = parsePixels(col.style.width);
				if (width === null) return null;
				total += width;
			}

			return total || null;
		};

		const syncTableWidth = () => {
			const tableWidth = getTableWidth();

			if (tableWidth) table.style.setProperty(TABLE_WIDTH_PROPERTY, `${tableWidth}px`);
			else table.style.removeProperty(TABLE_WIDTH_PROPERTY);
		};

		syncTableWidth();

		const observer = new MutationObserver(syncTableWidth);
		observer.observe(colgroup, { attributeFilter: ["style"], childList: true, subtree: true });

		return () => observer.disconnect();
	}, []);

	return (
		<>
			<colgroup ref={colgroupRef}>
				{widths.map((width, i) => (
					<col
						// biome-ignore lint/suspicious/noArrayIndexKey: a new width is a new <col>, which drops what the resizer wrote on the old one
						key={`${i}-${width}`}
						style={width ? { minWidth: toCss(width), width: toCss(width) } : undefined}
					/>
				))}
			</colgroup>
			<thead contentEditable="false" style={{ userSelect: "none" }} suppressContentEditableWarning>
				<tr style={{ visibility: "hidden" }}>
					{widths.map((width, i) => (
						<td
							contentEditable="false"
							// biome-ignore lint/suspicious/noArrayIndexKey: just need a row with cells in order to know the column width in safari
							key={i}
							style={{ height: "0px", padding: "0", border: "none" }}
							{...(width ? { [FIXED_COLUMN_ATTRIBUTE]: "" } : {})}
						/>
					))}
				</tr>
			</thead>
		</>
	);
};

export default memo(ColGroup);
