/** biome-ignore-all lint/style/useNamingConvention: __esModule is jest's ESM interop flag */
import { repoColumn, repoColumnId } from "@ext/enterprise/components/admin/settings/resources/model/repoColumn";
import type { AvailableCatalog } from "@ext/enterprise/types/AvailableCatalog";
import { render, screen } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";

jest.mock("@ext/localization/locale/translate", () => ({
	__esModule: true,
	default: (key: string) => key,
}));

const catalogs = new Map<string, AvailableCatalog>([
	["dr/gramax", { name: "gramax", repo: "dr/gramax", branch: "master", title: "Gramax Docs" }],
]);

type Row = { resourceId: string };

const column = repoColumn<Row>({ catalogs, getValue: (row) => row.resourceId });

const sortValue = (resourceId: string) => (column.accessorFn as (row: Row) => string)({ resourceId });

const matches = (resourceId: string, query: string) =>
	(column.filterFn as (row: { original: Row }, columnId: string, query: string) => boolean)(
		{ original: { resourceId } },
		repoColumnId,
		query,
	);

const renderCell = (resourceId: string) => {
	const cell = column.cell as (ctx: { row: { original: Row } }) => JSX.Element;
	render(<TooltipProvider>{cell({ row: { original: { resourceId } } })}</TooltipProvider>);
};

describe("repoColumn", () => {
	it("shows the catalog title instead of the repo path", () => {
		renderCell("dr/gramax");

		expect(screen.getByText("Gramax Docs")).toBeTruthy();
		expect(screen.queryByText("dr/gramax")).toBeNull();
	});

	it("falls back to the last path segment when the catalog has no title", () => {
		renderCell("dr/unknown-repo");

		expect(screen.getByText("unknown-repo")).toBeTruthy();
	});

	it("sorts by the displayed text", () => {
		expect(sortValue("dr/gramax")).toBe("Gramax Docs");
		expect(sortValue("dr/unknown-repo")).toBe("unknown-repo");
	});

	it("searches only by the title when it exists", () => {
		expect(matches("dr/gramax", "gramax docs")).toBe(true);
		expect(matches("dr/gramax", "dr/")).toBe(false);
	});

	it("searches by the repo path when there is no title", () => {
		expect(matches("dr/unknown-repo", "dr/unknown")).toBe(true);
	});
});
