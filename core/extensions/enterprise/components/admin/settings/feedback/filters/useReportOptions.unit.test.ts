import { act, renderHook } from "@testing-library/react";
import { useReportOptions } from "./useReportOptions";

const mockOptions = jest.fn();

jest.mock("@ext/enterprise/components/admin/contexts/SettingsContext", () => ({
	useSettings: () => ({ getFeedbackReportOptions: mockOptions }),
}));

beforeEach(() => {
	mockOptions.mockReset();
	mockOptions.mockResolvedValue({
		items: [
			{ value: "docs/deposits/income", label: "Income", hint: "Вклады › Основная линейка" },
			{ value: "docs", label: "Вклады" },
		],
		hasMore: true,
		nextCursor: 25,
	});
});

describe("filter list of a report", () => {
	test("asks GES for the list of the kind with the search and the page of the submenu, and gives it the values", async () => {
		const { result } = renderHook(() => useReportOptions("ratings", "articles"));

		let page: unknown;
		await act(async () => {
			page = await result.current.fetchItems("inc", 25, 25);
		});

		expect(mockOptions).toHaveBeenCalledWith("articles", { kind: "ratings", search: "inc", limit: 25, cursor: 25 });
		expect(page).toEqual({ items: ["docs/deposits/income", "docs"], hasMore: true, nextCursor: 25 });
	});

	test("names a value by the label GES gave, with the hint in brackets and never the value", async () => {
		const { result } = renderHook(() => useReportOptions("comments", "articles"));
		await act(async () => {
			await result.current.fetchItems();
		});

		expect(result.current.getItemLabel("docs/deposits/income")).toBe("Income (Вклады › Основная линейка)");
		expect(result.current.getItemLabel("docs")).toBe("Вклады");
	});

	test("shows a value it has no label for as it is", () => {
		const { result } = renderHook(() => useReportOptions("comments", "authors"));

		expect(result.current.getItemLabel("maria@bank.ru")).toBe("maria@bank.ru");
	});

	test("answers nothing when GES does not answer", async () => {
		mockOptions.mockResolvedValue(null);
		const { result } = renderHook(() => useReportOptions("comments", "catalogs"));

		await expect(result.current.fetchItems()).resolves.toBeNull();
	});
});
