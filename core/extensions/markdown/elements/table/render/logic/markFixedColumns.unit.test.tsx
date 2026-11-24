import markFixedColumns from "@ext/markdown/elements/table/render/logic/markFixedColumns";
import { render } from "@testing-library/react";
import type { ReactNode } from "react";

// The props a reading-mode cell gets from the renderer.
const Cell = ({ colspan, rowspan, children, ...rest }: { colspan?: number; rowspan?: number; children: ReactNode }) => (
	<td colSpan={colspan} rowSpan={rowspan} {...rest}>
		{children}
	</td>
);

const rows = (fixed: boolean[], markup: JSX.Element[]) =>
	render(
		<table>
			<tbody>{markFixedColumns(markup, fixed)}</tbody>
		</table>,
	).container.querySelectorAll("td");

const marked = (cells: NodeListOf<HTMLTableCellElement>) =>
	Array.from(cells, (cell) => `${cell.textContent}:${cell.hasAttribute("data-col-fixed")}`);

describe("Reading mode fixed columns", () => {
	test("every row is marked by the widths of the first one", () => {
		const cells = rows(
			[true, false],
			[
				<tr key="1">
					<Cell>a</Cell>
					<Cell>b</Cell>
				</tr>,
				<tr key="2">
					<Cell>c</Cell>
					<Cell>d</Cell>
				</tr>,
			],
		);
		expect(marked(cells)).toEqual(["a:true", "b:false", "c:true", "d:false"]);
	});

	test("a cell under a rowspan sits in the column after it", () => {
		const cells = rows(
			[false, true],
			[
				<tr key="1">
					<Cell rowspan={2}>a</Cell>
					<Cell>b</Cell>
				</tr>,
				<tr key="2">
					<Cell>c</Cell>
				</tr>,
			],
		);
		expect(marked(cells)).toEqual(["a:false", "b:true", "c:true"]);
	});

	test("a cell spanning a column without a width stays unmarked", () => {
		const cells = rows(
			[true, false],
			[
				<tr key="1">
					<Cell colspan={2}>a</Cell>
				</tr>,
			],
		);
		expect(marked(cells)).toEqual(["a:false"]);
	});
});
