import type { Table, TableWithRefs } from "@ext/tableDB/table";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import { TableDB } from "./DbTable";

jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string) => key,
}));
jest.mock("@ui-kit/Icon", () => ({ Icon: () => null }));

const makeTable = (code: string, description: string): Table => ({
	code,
	title: { default: code },
	description: { default: description },
	subtitle: "",
	tags: "",
	fields: [
		{
			code: "id",
			title: { default: "ID" },
			description: { default: "" },
			sqlType: "bigint",
			primary: true,
			nullable: false,
			refObject: "",
			tags: "",
		},
	],
});

describe("TableDB", () => {
	test("handles transitioning object between a table, null, and error without violating hook order", () => {
		const table = makeTable("period", "Reporting period");
		const { rerender } = render(
			<TooltipProvider>
				<TableDB object={table} />
			</TooltipProvider>,
		);

		expect(screen.getByText("Reporting period")).toBeTruthy();

		expect(() =>
			rerender(
				<TooltipProvider>
					<TableDB object={null} />
				</TooltipProvider>,
			),
		).not.toThrow();
		expect(() =>
			rerender(
				<TooltipProvider>
					<TableDB error={{ message: "broken", stack: "" }} object={table} />
				</TooltipProvider>,
			),
		).not.toThrow();
		expect(() =>
			rerender(
				<TooltipProvider>
					<TableDB object={table} />
				</TooltipProvider>,
			),
		).not.toThrow();
		expect(screen.getByText("Reporting period")).toBeTruthy();
	});

	test("opens only the clicked foreign-key table popover and ignores header clicks", async () => {
		const refPeriod = makeTable("period", "Period reference details");
		const refLoad = makeTable("load", "Load reference details");
		const mainTable: TableWithRefs = {
			code: "customer_debit",
			title: { default: "Customer Debit" },
			description: { default: "Main table" },
			subtitle: "",
			tags: "",
			fields: [
				{
					code: "id_period_start",
					title: { default: "Start Period" },
					description: { default: "" },
					sqlType: "int",
					nullable: true,
					refObject: "period",
					tags: "",
				},
				{
					code: "id_period_end",
					title: { default: "End Period" },
					description: { default: "" },
					sqlType: "int",
					nullable: true,
					refObject: "period",
					tags: "",
				},
				{
					code: "id_load",
					title: { default: "Load" },
					description: { default: "" },
					sqlType: "int",
					nullable: true,
					refObject: "load",
					tags: "",
				},
			],
			refs: {
				id_period_start: refPeriod,
				id_period_end: refPeriod,
				id_load: refLoad,
			},
		};

		render(
			<TooltipProvider>
				<TableDB object={mainTable} />
			</TooltipProvider>,
		);

		fireEvent.click(screen.getByText("customer_debit"));
		expect(screen.queryByRole("dialog")).toBeNull();

		fireEvent.click(screen.getAllByText("period")[0]);

		const dialogs = await screen.findAllByRole("dialog");
		expect(dialogs).toHaveLength(1);
		expect(screen.getByText("Period reference details")).toBeTruthy();

		fireEvent.keyDown(dialogs[0], { key: "Escape" });
		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	});
});
