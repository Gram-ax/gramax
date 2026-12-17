import { render } from "@testing-library/react";
import type { Cell } from "@ui-kit/DataTable";
import { TableCellComponent } from "./TableCellComponent";
import { TABLE_DRAGGABLE_COLUMN_CODE, TABLE_EDIT_COLUMN_CODE, TABLE_SELECT_COLUMN_CODE } from "./TableComponent";

const createMockCell = (id: string, cellClassName?: string) =>
	({
		column: {
			id,
			columnDef: {
				cell: () => <span>cell</span>,
				size: 32,
				meta: cellClassName ? { cellClassName } : undefined,
			},
		},
		getContext: () => ({}),
	}) as unknown as Cell<unknown, unknown>;

describe("TableCellComponent", () => {
	it.each([TABLE_SELECT_COLUMN_CODE, TABLE_EDIT_COLUMN_CODE, TABLE_DRAGGABLE_COLUMN_CODE])(
		"omits overflow clipping and text-ellipsis fade on %s control column",
		(columnId) => {
			const { container } = render(
				<table>
					<tbody>
						<tr>
							<TableCellComponent cell={createMockCell(columnId, "!pr-0")} />
						</tr>
					</tbody>
				</table>,
			);

			const td = container.querySelector("td");
			const tokens = td?.className.split(/\s+/) ?? [];

			expect(tokens).not.toContain("overflow-hidden");
			expect(tokens).not.toContain("text-ellipsis");
			expect(tokens).toContain("!pr-0");
		},
	);

	it("keeps overflow clipping and text-ellipsis fade on data columns and allows meta overrides", () => {
		const { container } = render(
			<table>
				<tbody>
					<tr>
						<TableCellComponent cell={createMockCell("email")} />
						<TableCellComponent cell={createMockCell("custom", "overflow-visible text-fade-none")} />
					</tr>
				</tbody>
			</table>,
		);

		const [emailCell, customCell] = Array.from(container.querySelectorAll("td"));
		const emailTokens = emailCell?.className.split(/\s+/) ?? [];
		const customTokens = customCell?.className.split(/\s+/) ?? [];

		expect(emailTokens).toContain("overflow-hidden");
		expect(emailTokens).toContain("text-ellipsis");
		expect(customTokens).toContain("overflow-visible");
		expect(customTokens).not.toContain("overflow-hidden");
		expect(customTokens).toContain("text-fade-none");
	});
});
