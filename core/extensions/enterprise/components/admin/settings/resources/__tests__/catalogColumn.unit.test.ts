/** biome-ignore-all lint/style/useNamingConvention: __esModule is jest's ESM interop flag */
import { makeRepo } from "@ext/enterprise/components/admin/settings/__tests__/fixtures";
import type { GesRepo } from "@ext/enterprise/components/admin/settings/members/model/Member";
import { toCatalogRow } from "@ext/enterprise/components/admin/settings/resources/model/CatalogRow";
import {
	catalogColumn,
	catalogColumnId,
} from "@ext/enterprise/components/admin/settings/resources/model/catalogColumn";
import { SelectableTable } from "@ext/enterprise/components/admin/ui-kit/table/SelectableTable";
import type { AvailableCatalog } from "@ext/enterprise/types/AvailableCatalog";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import { createElement } from "react";

jest.mock("@ext/localization/locale/translate", () => ({
	__esModule: true,
	default: (key: string) => key,
}));

const catalogs = new Map<string, AvailableCatalog>([
	[
		"dr/gramax",
		{
			name: "gramax",
			repo: "dr/gramax",
			branch: "master",
			title: "Gramax Docs",
			description: "Документация пользователя",
		},
	],
	[
		"dr/platform",
		{
			name: "platform",
			repo: "dr/platform",
			branch: "master",
			title: "Платформа",
			description: "Внутренние регламенты",
		},
	],
]);

const repos: GesRepo[] = [
	makeRepo("dr/gramax"),
	makeRepo("dr/platform"),
	makeRepo("archive/user-platform"),
	makeRepo("dr/handbook"),
];

const renderTable = (onRowClick = jest.fn()) => {
	render(
		createElement(
			TooltipProvider,
			null,
			createElement(SelectableTable<GesRepo>, {
				columns: [catalogColumn<GesRepo>({ getRow: (row) => toCatalogRow(row.id, catalogs.get(row.id)) })],
				data: repos,
				getRowId: (row) => row.id,
				onRowClick,
				onRowSelectionChange: jest.fn(),
				rowSelection: {},
				searchColumnId: catalogColumnId,
			}),
		),
	);
	return onRowClick;
};

test("кэш с названием и описанием: строка показывает их, без group/repo", () => {
	renderTable();

	expect(screen.getByText("Gramax Docs")).toBeTruthy();
	expect(screen.getByText("Документация пользователя")).toBeTruthy();
	expect(screen.queryByText("dr/gramax")).toBeNull();
});

test("поиск по названию находит строку Gramax Docs", async () => {
	renderTable();

	fireEvent.change(screen.getByPlaceholderText("enterprise.admin.search"), { target: { value: "Gramax Docs" } });

	await waitFor(() => {
		expect(screen.getByText("Gramax Docs")).toBeTruthy();
		expect(screen.queryByText("Платформа")).toBeNull();
		expect(screen.queryByText("user-platform")).toBeNull();
	});
});

test("поиск по коду не находит каталог с названием", async () => {
	renderTable();

	fireEvent.change(screen.getByPlaceholderText("enterprise.admin.search"), { target: { value: "platform" } });

	await waitFor(() => {
		expect(screen.queryByText("Платформа")).toBeNull();
		expect(screen.queryByText("Gramax Docs")).toBeNull();
		expect(screen.getByText("user-platform")).toBeTruthy();
	});
});

test.each(["user-platform", "archive/user-platform"])("без названия каталог находится по коду %s", async (query) => {
	renderTable();

	fireEvent.change(screen.getByPlaceholderText("enterprise.admin.search"), { target: { value: query } });

	await waitFor(() => {
		expect(screen.getByText("user-platform")).toBeTruthy();
		expect(screen.queryByText("Gramax Docs")).toBeNull();
		expect(screen.queryByText("Платформа")).toBeNull();
	});
});

test("сортировка идёт по показанному тексту, а не по пути", () => {
	renderTable();

	fireEvent.click(screen.getByRole("button", { name: /name/ }));

	const [, ...rows] = screen.getAllByRole("row");
	expect(rows.map((row) => row.textContent)).toEqual([
		expect.stringContaining("Gramax Docs"),
		expect.stringContaining("handbook"),
		expect.stringContaining("user-platform"),
		expect.stringContaining("Платформа"),
	]);
});

test("без метаданных: последний сегмент пути и доступное редактирование", () => {
	const onRowClick = renderTable();

	expect(screen.getByText("user-platform")).toBeTruthy();
	expect(screen.queryByText("archive/user-platform")).toBeNull();

	const row = screen.getByText("user-platform").closest("tr");
	fireEvent.click(row.querySelector(".cursor-pointer"));
	expect(onRowClick).toHaveBeenCalledWith(expect.objectContaining({ id: "archive/user-platform" }));
});
