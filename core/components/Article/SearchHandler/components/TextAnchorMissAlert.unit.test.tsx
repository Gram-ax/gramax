import { useTextAnchorMissStore } from "@components/Article/SearchHandler/stores/textAnchorMiss";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { TextAnchorMissAlert } from "./TextAnchorMissAlert";

jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string) => key,
}));
jest.mock("@ui-kit/Alert", () => ({
	Alert: ({ children }: { children: React.ReactNode }) => <div role="alert">{children}</div>,
	AlertTitle: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
	AlertIcon: () => null,
	AlertButton: ({ children, onClick }: { children: React.ReactNode; onClick: () => void }) => (
		<button onClick={onClick} type="button">
			{children}
		</button>
	),
}));

const miss = (path: string | null) => act(() => useTextAnchorMissStore.getState().setMissedPath(path));

describe("TextAnchorMissAlert", () => {
	afterEach(() => miss(null));

	test("is absent while the fragment is found or not yet searched", () => {
		render(<TextAnchorMissAlert articlePath="a" />);

		expect(screen.queryByRole("alert")).toBeNull();
	});

	test("says that the place was not found and closes", () => {
		render(<TextAnchorMissAlert articlePath="a" />);
		miss("a");

		expect(screen.getByRole("alert").textContent).toContain("article.anchor-missing");
		fireEvent.click(screen.getByText("close"));
		expect(screen.queryByRole("alert")).toBeNull();
	});

	test("shows again for the next miss", () => {
		render(<TextAnchorMissAlert articlePath="a" />);
		miss("a");
		fireEvent.click(screen.getByText("close"));
		miss("a");

		expect(screen.getByRole("alert")).toBeTruthy();
	});

	test("does not stay above another article", () => {
		const view = render(<TextAnchorMissAlert articlePath="a" />);
		miss("a");
		view.rerender(<TextAnchorMissAlert articlePath="b" />);

		expect(screen.queryByRole("alert")).toBeNull();
		expect(useTextAnchorMissStore.getState().missedPath).toBeNull();
	});

	test("does not show a miss of another article", () => {
		render(<TextAnchorMissAlert articlePath="b" />);
		miss("a");

		expect(screen.queryByRole("alert")).toBeNull();
	});
});
