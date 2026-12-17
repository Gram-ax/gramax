// biome-ignore-all lint/style/useNamingConvention: Jest ESM mock markers
import { AdminNavigationProvider } from "@ext/enterprise/components/admin/contexts/AdminNavigationContext";
import { SettingsContext, type SettingsContextType } from "@ext/enterprise/components/admin/contexts/SettingsContext";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Toaster } from "@ui-kit/Toast";
import { TooltipProvider } from "@ui-kit/Tooltip";
import type { ReactNode } from "react";
import { FormAttemptsSection } from "./FormAttemptsSection";
import { FormExportMenu } from "./FormExportMenu";

jest.mock("@ext/localization/locale/translate", () => ({
	__esModule: true,
	default: (key: string) => key,
	getCurrentLanguage: () => "ru",
}));

const originalIntersectionObserver = global.IntersectionObserver;

beforeAll(() => {
	global.IntersectionObserver = jest.fn(() => ({
		observe: jest.fn(),
		unobserve: jest.fn(),
		disconnect: jest.fn(),
	})) as unknown as typeof IntersectionObserver;
});

afterAll(() => {
	global.IntersectionObserver = originalIntersectionObserver;
});

const range = { from: new Date(2026, 9, 1), to: new Date(2026, 9, 20) };

const renderWith = (settings: Partial<SettingsContextType>, children: ReactNode) =>
	render(
		<AdminNavigationProvider>
			<SettingsContext.Provider value={settings as SettingsContextType}>
				<TooltipProvider>
					<Toaster />
					{children}
				</TooltipProvider>
			</SettingsContext.Provider>
		</AdminNavigationProvider>,
	);

describe("FormAttemptsSection", () => {
	it("requests attempts of the form, version and period", async () => {
		const getQuizUsersAnswers = jest.fn(async () => ({ data: [], has_more: false, next_cursor: null }));

		renderWith(
			{ getQuizUsersAnswers, getQuizForms: async () => [], searchAnsweredUsers: async () => [] },
			<FormAttemptsSection articleId={7} range={range} version="h2" />,
		);

		await waitFor(() => expect(getQuizUsersAnswers).toHaveBeenCalled());
		const [cursor, , filters] = getQuizUsersAnswers.mock.calls[0] as unknown as [
			unknown,
			number,
			Record<string, unknown>,
		];
		expect(cursor).toBeNull();
		expect(filters).toMatchObject({ articleId: 7, hash: "h2", from: range.from, to: range.to });
	});

	it("narrows the period to the selected week", async () => {
		const getQuizUsersAnswers = jest.fn(async () => ({ data: [], has_more: false, next_cursor: null }));
		const week = { from: new Date(2026, 9, 5), to: new Date(2026, 9, 11, 23, 59, 59, 999) };

		renderWith(
			{ getQuizUsersAnswers, getQuizForms: async () => [], searchAnsweredUsers: async () => [] },
			<FormAttemptsSection articleId={7} narrowTo={week} range={range} version={null} />,
		);

		await waitFor(() => expect(getQuizUsersAnswers).toHaveBeenCalled());
		const filters = (getQuizUsersAnswers.mock.calls[0] as unknown as [unknown, number, Record<string, unknown>])[2];
		expect(filters).toMatchObject({ from: week.from, to: week.to });
		expect(filters.hash).toBeUndefined();
	});
});

describe("FormExportMenu", () => {
	it("sends the form, period and version", async () => {
		URL.createObjectURL = jest.fn(() => "blob:quiz");
		URL.revokeObjectURL = jest.fn();
		jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
		const exportQuizResults = jest.fn(async () => new Blob(["x"]));

		renderWith({ exportQuizResults }, <FormExportMenu articleId={7} range={range} version="h2" />);
		fireEvent.keyDown(screen.getByRole("button", { name: "actions" }), { key: "Enter" });
		fireEvent.click(await screen.findByRole("menuitem", { name: /CSV/ }));

		await waitFor(() => expect(exportQuizResults).toHaveBeenCalled());
		const [params] = exportQuizResults.mock.calls[0] as unknown as [
			{ format: string; filters: Record<string, unknown> },
		];
		expect(params.format).toBe("csv");
		expect(params.filters).toMatchObject({ articleId: 7, hash: "h2", from: range.from, to: range.to });
	});
});
