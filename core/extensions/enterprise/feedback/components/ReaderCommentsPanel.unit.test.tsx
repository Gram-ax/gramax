import { READER_COMMENTS_PANEL_ID } from "@ext/enterprise/feedback/logic/useReaderCommentsOn";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { usePanelToggle } from "@ui-kit/FloatingPanel";
import type { ReactNode } from "react";
import { ReaderCommentsPanel } from "./ReaderCommentsPanel";

let mockOn = true;

jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string) => key,
}));
jest.mock("@ext/enterprise/feedback/logic/useReaderCommentsOn", () => ({
	...jest.requireActual("@ext/enterprise/feedback/logic/useReaderCommentsOn"),
	useReaderCommentsOn: () => mockOn,
}));
jest.mock("@core-ui/ContextServices/ArticleProps", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: { value: { logicPath: "docs/a" } },
}));
jest.mock("@ext/enterprise/feedback/components/discussion/ArticleDiscussion", () => ({
	ArticleDiscussion: ({ placement }: { placement: string }) => <div data-testid="discussion">{placement}</div>,
}));
// The layout that gives a panel its window is not mounted here: the panel draws its content in place.
jest.mock("@ui-kit/FloatingPanel", () => {
	const actual = jest.requireActual("@ui-kit/FloatingPanel");
	return {
		...actual,
		FloatingPanel: ({ id, title, children }: { id: string; title: string; children: ReactNode }) => {
			actual.useRegisterPanel(id, title);
			return <div data-testid="panel">{children}</div>;
		},
	};
});

const Row = () => {
	const { toggle } = usePanelToggle(READER_COMMENTS_PANEL_ID);
	return (
		<button onClick={toggle} type="button">
			row
		</button>
	);
};

beforeEach(() => {
	mockOn = true;
});

describe("ReaderCommentsPanel", () => {
	test("a click on the row opens the panel with the discussion of the article, and a second one closes it", () => {
		render(
			<>
				<Row />
				<ReaderCommentsPanel />
			</>,
		);
		expect(screen.queryByTestId("discussion")).toBeNull();

		act(() => fireEvent.click(screen.getByText("row")));
		expect(screen.getByTestId("discussion").textContent).toBe("panel");

		act(() => fireEvent.click(screen.getByText("row")));
		expect(screen.queryByTestId("discussion")).toBeNull();
	});

	test("is not there where the editor does not show the comments of readers", () => {
		mockOn = false;

		render(<ReaderCommentsPanel />);

		expect(screen.queryByTestId("panel")).toBeNull();
	});
});
