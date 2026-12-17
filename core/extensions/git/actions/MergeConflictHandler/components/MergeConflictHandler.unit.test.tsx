import FileInputMergeConflict from "@ext/git/actions/MergeConflictHandler/Monaco/logic/FileInputMergeConflict";
import type { GitMergeResultContent } from "@ext/git/actions/MergeConflictHandler/model/GitMergeResultContent";
import GitMergeStatus from "@ext/git/actions/MergeConflictHandler/model/GitMergeStatus";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import MergeConflictHandler from "./MergeConflictHandler";

type MockFileInputProps = {
	value: string;
	onChange?: (value: string) => void;
	onMount?: (editor: unknown, monaco: unknown, fileInputMergeConflict: unknown) => void;
};

let lastFileInputProps: MockFileInputProps | null = null;
let fileInputMountCount = 0;

jest.mock("@components/Atoms/FileInput/FileInput", () => (props: MockFileInputProps) => {
	lastFileInputProps = props;
	fileInputMountCount += 1;
	return <div data-testid="mock-file-input" data-value={props.value} />;
});

jest.mock(
	"@ext/git/core/GitConflict/components/ArticleConflictFileView",
	() =>
		({
			onResolve,
			path,
			selectedSide,
		}: {
			path: string;
			selectedSide?: "mine" | "incoming" | null;
			onResolve?: (side: "mine" | "incoming") => void;
		}) => (
			<div data-path={path} data-selected={selectedSide ?? ""} data-testid="mock-binary-view">
				<button onClick={() => onResolve?.("mine")} type="button">
					pick-mine
				</button>
				<button onClick={() => onResolve?.("incoming")} type="button">
					pick-incoming
				</button>
			</div>
		),
);

jest.mock("@components/Layouts/Sidebar", () => ({ title }: { title?: string }) => <span>{title}</span>);

jest.mock("../../Publish/components/SidebarArticleLink", () => ({ filePath }: { filePath: { path: string } }) => (
	<span>{filePath.path}</span>
));

jest.mock("@ext/git/actions/MergeConflictHandler/Monaco/logic/FileInputMergeConflict", () => ({
	getMergeConflictDescriptor: jest.fn(),
}));

const mockGetDescriptor = FileInputMergeConflict.getMergeConflictDescriptor as jest.Mock;

const createMockEditor = (initialModel = { id: "initial-model" }) => {
	let currentModel = initialModel;
	return {
		focus: jest.fn(),
		getModel: jest.fn(() => currentModel),
		layout: jest.fn(),
		restoreViewState: jest.fn(),
		saveViewState: jest.fn(() => ({ scrollTop: 42 })),
		setModel: jest.fn((model) => {
			currentModel = model;
		}),
	};
};

const createMockMonaco = () => ({
	editor: {
		createModel: jest.fn((content: string) => ({ content })),
	},
});

const renderHandler = (rawFiles: GitMergeResultContent[], onMerge = jest.fn()) => {
	const utils = render(
		<TooltipProvider>
			<MergeConflictHandler onMerge={onMerge} rawFiles={rawFiles} reverseMerge={false} />
		</TooltipProvider>,
	);
	return { ...utils, onMerge };
};

describe("MergeConflictHandler", () => {
	beforeEach(() => {
		jest.clearAllMocks();
		lastFileInputProps = null;
		fileInputMountCount = 0;
	});

	test("handles binary-only conflicts without mounting Monaco", () => {
		const rawFiles: GitMergeResultContent[] = [
			{ content: "", isBinary: true, path: "assets/a.png", status: GitMergeStatus.BothModified, title: "" },
			{ content: "", isBinary: true, path: "assets/b.pdf", status: GitMergeStatus.BothModified, title: "" },
		];

		const { onMerge } = renderHandler(rawFiles);

		expect(screen.queryByTestId("mock-file-input")).toBeNull();
		expect(fileInputMountCount).toBe(0);
		expect(screen.getByTestId("mock-binary-view").getAttribute("data-path")).toBe("assets/a.png");

		const getConfirmButton = () => screen.getByRole("button", { name: "Confirm" }) as HTMLButtonElement;
		expect(getConfirmButton().getAttribute("aria-disabled")).toBe("true");
		fireEvent.click(getConfirmButton());
		expect(onMerge).not.toHaveBeenCalled();

		fireEvent.click(screen.getByRole("button", { name: "pick-mine" }));
		expect(screen.getByTestId("mock-binary-view").getAttribute("data-selected")).toBe("mine");
		expect(getConfirmButton().getAttribute("aria-disabled")).toBe("true");

		fireEvent.click(screen.getByText("assets/b.pdf"));
		expect(screen.getByTestId("mock-binary-view").getAttribute("data-path")).toBe("assets/b.pdf");
		fireEvent.click(screen.getByRole("button", { name: "pick-incoming" }));

		expect(getConfirmButton().getAttribute("aria-disabled")).toBeNull();
		fireEvent.click(getConfirmButton());

		expect(onMerge).toHaveBeenCalledWith([
			expect.objectContaining({ content: "", isBinary: true, path: "assets/a.png", resolvedSide: "mine" }),
			expect.objectContaining({ content: "", isBinary: true, path: "assets/b.pdf", resolvedSide: "incoming" }),
		]);
	});

	test("handles mixed binary and text conflicts without losing binary resolution across Monaco mount and switches", () => {
		const rawFiles: GitMergeResultContent[] = [
			{ content: "", isBinary: true, path: "assets/a.png", status: GitMergeStatus.BothModified, title: "" },
			{
				content: "<<<<<<< ours\na\n=======\nb\n>>>>>>> theirs",
				path: "docs/a.md",
				status: GitMergeStatus.BothModified,
				title: "Doc A",
			},
		];

		mockGetDescriptor.mockReturnValue([{ id: 1 }]);
		const { onMerge } = renderHandler(rawFiles);

		const fileInput = screen.getByTestId("mock-file-input");
		expect(fileInput.getAttribute("data-value")).toBe(rawFiles[1].content);
		expect(fileInput.parentElement?.className).toContain("hidden");

		fireEvent.click(screen.getByRole("button", { name: "pick-incoming" }));
		expect(screen.getByTestId("mock-binary-view").getAttribute("data-selected")).toBe("incoming");

		const editor = createMockEditor();
		const monaco = createMockMonaco();
		const mergeConflictHelper = {
			codeLensText: null,
			haveConflictWithFileDelete: false,
			mergeConfilctDescriptor: [{ id: 1 }],
			onChange: jest.fn(),
		};

		act(() => {
			lastFileInputProps?.onMount?.(editor, monaco, mergeConflictHelper);
		});

		expect(editor.focus).not.toHaveBeenCalled();
		expect(screen.getByTestId("mock-binary-view").getAttribute("data-selected")).toBe("incoming");
		editor.saveViewState.mockClear();

		act(() => {
			lastFileInputProps?.onChange?.("should be ignored while binary is active");
		});

		fireEvent.click(screen.getByText("docs/a.md"));
		expect(editor.saveViewState).not.toHaveBeenCalled();
		expect(screen.queryByTestId("mock-binary-view")).toBeNull();
		expect(screen.getByTestId("mock-file-input").parentElement?.className).not.toContain("hidden");
		expect(editor.layout).toHaveBeenCalled();
		expect(editor.focus).toHaveBeenCalled();

		mergeConflictHelper.mergeConfilctDescriptor = [];
		act(() => {
			lastFileInputProps?.onChange?.("resolved markdown");
		});

		fireEvent.click(screen.getByText("assets/a.png"));
		expect(editor.saveViewState).toHaveBeenCalledTimes(1);
		expect(screen.getByTestId("mock-binary-view").getAttribute("data-selected")).toBe("incoming");
		expect(screen.getByTestId("mock-file-input").parentElement?.className).toContain("hidden");

		const confirmButton = screen.getByRole("button", { name: "Confirm" }) as HTMLButtonElement;
		expect(confirmButton.getAttribute("aria-disabled")).toBeNull();
		fireEvent.click(confirmButton);

		expect(onMerge).toHaveBeenCalledWith([
			expect.objectContaining({ content: "", isBinary: true, path: "assets/a.png", resolvedSide: "incoming" }),
			expect.objectContaining({ content: "resolved markdown", path: "docs/a.md" }),
		]);
	});
});
