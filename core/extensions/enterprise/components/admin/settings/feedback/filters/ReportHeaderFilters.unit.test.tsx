import { act, fireEvent, render, screen } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import type { ReportFilters } from "../reportTypes";
import { ReportHeaderFilters } from "./ReportHeaderFilters";

const mockOptions = jest.fn();
jest.mock("@ext/enterprise/components/admin/contexts/SettingsContext", () => ({
	useSettings: () => ({ getFeedbackReportOptions: mockOptions }),
}));

const filters: ReportFilters = {
	interval: "custom",
	startDate: "2026-10-01",
	endDate: "2026-10-27",
	search: "",
	catalogs: [],
	articles: [],
	authors: [],
	status: null,
};

const show = (onChange = jest.fn(), picked: Partial<ReportFilters> = {}) => {
	render(
		<TooltipProvider>
			<ReportHeaderFilters
				filters={{ ...filters, ...picked }}
				kind="comments"
				lists={["catalogs", "articles", "authors"]}
				onChange={onChange}
				searchPlaceholder="Поиск по статье или тексту"
			/>
		</TooltipProvider>,
	);
	return onChange;
};

beforeEach(() => {
	jest.useFakeTimers();
	mockOptions.mockResolvedValue({ items: [{ value: "vklady", label: "Вклады" }], hasMore: false, nextCursor: null });
});
afterEach(() => jest.useRealTimers());

describe("filters over a feedback report", () => {
	test("search by article or text once the typing stops", () => {
		const onChange = show();

		fireEvent.change(screen.getByPlaceholderText("Поиск по статье или тексту"), { target: { value: "вклад" } });
		expect(onChange).not.toHaveBeenCalled();
		act(() => jest.advanceTimersByTime(300));

		expect(onChange).toHaveBeenCalledWith({ search: "вклад" });
	});
});
