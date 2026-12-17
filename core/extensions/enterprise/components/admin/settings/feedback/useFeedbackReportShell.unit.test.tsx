import { renderHook } from "@testing-library/react";
import { useFeedbackReportShell } from "./useFeedbackReportShell";

const mockClearReportError = jest.fn();
let mockReportError: string | null = "unavailable";
jest.mock("@ext/enterprise/components/admin/contexts/SettingsContext", () => ({
	useSettings: () => ({
		settings: { feedback: { enabled: true } },
		ensureLoaded: jest.fn(),
		getTabError: () => null,
		isInitialLoading: () => false,
		healthcheckDataProvider: jest.fn(),
		reportError: mockReportError,
		clearReportError: mockClearReportError,
	}),
}));
let mockHealthy: boolean | undefined = true;
jest.mock("@ext/enterprise/components/admin/settings/HealthCheck", () => ({
	useHealthCheck: () => ({ isHealthy: mockHealthy, healthCheckLoader: null }),
}));

describe("page of a feedback report", () => {
	test("opens without the error another report page left behind", () => {
		renderHook(() => useFeedbackReportShell());

		expect(mockClearReportError).toHaveBeenCalledTimes(1);
	});

	test("draws no loader of its own: the table shows while the database is checked, then the report or why not", () => {
		mockReportError = null;
		mockHealthy = undefined;
		const { result, rerender } = renderHook(() => useFeedbackReportShell());
		expect(result.current).toEqual({ placeholder: null, pending: true });

		mockHealthy = true;
		rerender();
		expect(result.current).toEqual({ placeholder: null, pending: false });

		mockHealthy = false;
		rerender();
		expect(result.current.placeholder).not.toBeNull();
		expect(result.current.pending).toBe(false);
	});
});
