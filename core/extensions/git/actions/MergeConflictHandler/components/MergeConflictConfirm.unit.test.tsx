/** biome-ignore-all lint/style/useNamingConvention: Jest ESM mock markers */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import MergeConflictConfirm from "./MergeConflictConfirm";

const mockPushQuery = jest.fn();
const mockResetValue = jest.fn();
const mockUpdateArticle = jest.fn();
const mockSetDefaultView = jest.fn();
const mockFetch = jest.fn(async (..._args: unknown[]) => ({
	json: async (): Promise<unknown> => ({ ok: true }),
	ok: true,
}));
const mockTryOpenMergeConflict = jest.fn();

jest.mock("@ext/git/actions/MergeConflictHandler/logic/tryOpenMergeConflict", () => ({
	__esModule: true,
	default: (...args: unknown[]) => mockTryOpenMergeConflict(...args),
}));

jest.mock("@core/Api/useRouter", () => ({
	useRouter: () => ({ pushQuery: mockPushQuery, query: { diff: "1" } }),
}));

jest.mock("@core-ui/ApiServices/FetchService", () => ({
	__esModule: true,
	default: { fetch: (...args: unknown[]) => mockFetch(...args) },
}));

jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => {
	const creator = { abortMerge: () => "abort-merge" };
	const getCreator = () => creator;
	return { useApiUrlCreator: getCreator, useGetApiUrlCreator: () => getCreator };
});

jest.mock("@core-ui/ContextServices/ModalToOpenService/ModalToOpenService", () => ({
	__esModule: true,
	default: { resetValue: (...args: unknown[]) => mockResetValue(...args) },
}));

jest.mock("@core-ui/ContextServices/views/articleView/ArticleViewService", () => ({
	__esModule: true,
	default: { setDefaultView: (...args: unknown[]) => mockSetDefaultView(...args) },
}));

jest.mock("@ext/git/actions/Branch/BranchUpdaterService/logic/BranchUpdaterService", () => ({
	__esModule: true,
	default: { updateBranch: jest.fn() },
}));

jest.mock("@components/Article/ArticleUpdater/ArticleUpdaterService", () => ({
	__esModule: true,
	default: { update: (...args: unknown[]) => mockUpdateArticle(...args) },
}));

jest.mock("@ui-kit/AlertDialog", () => {
	const React = jest.requireActual<typeof import("react")>("react");
	const Component = ({ children }: { children?: React.ReactNode }) => React.createElement("div", null, children);
	return {
		AlertDialog: ({
			children,
			onOpenChange,
		}: {
			children?: React.ReactNode;
			onOpenChange?: (open: boolean) => void;
		}) =>
			React.createElement(
				"div",
				null,
				children,
				React.createElement("button", { "aria-label": "Close dialog", onClick: () => onOpenChange?.(false) }),
			),
		AlertDialogAction: ({ children, onClick }: { children?: React.ReactNode; onClick?: () => void }) =>
			React.createElement("button", { onClick }, children),
		AlertDialogCancel: Component,
		AlertDialogContent: Component,
		AlertDialogDescription: Component,
		AlertDialogFooter: Component,
		AlertDialogHeader: Component,
		AlertDialogIcon: Component,
		AlertDialogTitle: Component,
	};
});

beforeEach(() => jest.clearAllMocks());

test("opens an unparseable article conflict in the markdown renderer", () => {
	render(
		<MergeConflictConfirm
			mergeData={
				{
					ok: false,
					mergeFiles: [
						{ content: "<<<<<<< HEAD\nmine\n=======\nincoming\n>>>>>>> main", path: "article.md" },
					],
				} as never
			}
		/>,
	);

	fireEvent.click(screen.getByRole("button", { name: "Resolve conflict" }));

	expect(mockResetValue).toHaveBeenCalledTimes(1);
	expect(mockPushQuery).toHaveBeenCalledWith({ diff: "1", mode: "markdown" });
});

test("opens a persisted article conflict in the interactive article", () => {
	render(
		<MergeConflictConfirm
			mergeData={
				{
					conflictsPaths: ["article.md"],
					mergeFiles: [],
					ok: false,
				} as never
			}
		/>,
	);

	fireEvent.click(screen.getByRole("button", { name: "Resolve conflict" }));

	expect(mockResetValue).toHaveBeenCalledTimes(1);
	expect(mockSetDefaultView).toHaveBeenCalledTimes(1);
	expect(mockPushQuery).toHaveBeenCalledWith({ diff: "1", mode: undefined });
	expect(mockUpdateArticle).toHaveBeenCalledTimes(1);
});

test("cancelling a persisted article conflict calls the sync off", async () => {
	render(
		<MergeConflictConfirm
			mergeData={
				{
					conflictsPaths: ["article.md"],
					mergeFiles: [],
					ok: false,
				} as never
			}
		/>,
	);

	fireEvent.click(screen.getByRole("button", { name: "Close dialog" }));

	// Nothing else takes the incoming side away: the merge state is already gone, and what it left
	// in the articles lives in the manifest, which only this call clears.
	await waitFor(() => expect(mockFetch).toHaveBeenCalledWith("abort-merge"));
	await waitFor(() => expect(mockResetValue).toHaveBeenCalledTimes(1));
	expect(mockUpdateArticle).toHaveBeenCalledTimes(1);
});

test("reopens itself on the conflict a failed abort replay leaves, without refreshing the article", async () => {
	const conflict = { caller: "sync", mergeFiles: [{ content: "<<<<<<<", path: ".gitignore" }], ok: false };
	mockFetch.mockResolvedValueOnce({ json: async () => conflict, ok: true });
	const onAbort = jest.fn();
	render(<MergeConflictConfirm mergeData={{ ...conflict } as never} onAbort={onAbort} title="Sync failed" />);

	fireEvent.click(screen.getByRole("button", { name: "Close dialog" }));

	await waitFor(() => expect(mockTryOpenMergeConflict).toHaveBeenCalledTimes(1));
	expect(mockTryOpenMergeConflict).toHaveBeenCalledWith(
		expect.objectContaining({
			errorText: "Your local changes could not be restored without a conflict. Resolve it to keep them.",
			mergeData: conflict,
			onAbort,
			title: "Sync failed",
		}),
	);
	expect(mockUpdateArticle).not.toHaveBeenCalled();
	expect(onAbort).not.toHaveBeenCalled();
});
