/** biome-ignore-all lint/style/useNamingConvention: Jest ESM mock markers */

const mockFetchDiff = jest.fn();
const mockNotify = jest.fn();

jest.mock("@core/Api/useRouter", () => ({ useRouter: () => ({ path: "/A/article" }) }));
jest.mock("@core-ui/ContextServices/views/articleView/ArticleViewService", () => ({
	__esModule: true,
	default: { setDefaultView: jest.fn() },
}));
jest.mock("@ext/errorHandlers/client/ErrorConfirmService", () => ({
	__esModule: true,
	default: { notify: (error: unknown) => mockNotify(error) },
}));
jest.mock("@ext/git/core/Diff/components/ArticleDiffModeView", () => ({ __esModule: true, default: () => null }));
jest.mock("@ext/git/core/Diff/components/LoadingWithDiffBottomBar", () => ({
	__esModule: true,
	default: () => <div>Loading</div>,
}));
jest.mock("@ext/git/core/Diff/logic/hooks/useFetchDiffData", () => ({
	__esModule: true,
	default: () => mockFetchDiff,
}));

import ErrorCode from "@ext/errorHandlers/model/ErrorCode";
import type SideBarData from "@ext/git/actions/Publish/model/SideBarData";
import { FileStatus } from "@ext/Watchers/model/FileStatus";
import { render, screen, waitFor } from "@testing-library/react";
import ProviderArticleDiffView from "./ProviderArticleDiffView";

const file = ".gramax/fragments/example.md";
const entry = {
	data: { filePath: { path: file, oldPath: file }, status: FileStatus.modified, title: "Example" },
} as unknown as SideBarData;

const renderView = () =>
	render(<ProviderArticleDiffView entry={entry} oldScope={{ commit: "base" }} scope={{ commit: "head" }} />);

beforeEach(() => {
	mockFetchDiff.mockReset();
	mockNotify.mockReset();
});

it("hands an unexpected error of the diff request to the standard error dialog", async () => {
	const cause = new Error("network is down");
	mockFetchDiff.mockRejectedValue(cause);

	renderView();

	await waitFor(() => expect(mockNotify).toHaveBeenCalledTimes(1));
	expect(mockNotify.mock.calls[0][0].props.errorCode).toBe(ErrorCode.CommandFailed);
	expect(mockNotify.mock.calls[0][0].cause).toBe(cause);
	expect(screen.queryByRole("alert")).toBeNull();
});

it("shows the error placeholder when a version did not come back", async () => {
	mockFetchDiff.mockResolvedValue({ newData: undefined, oldData: { content: "old", editTree: null } });

	renderView();

	expect(await screen.findByRole("alert")).toBeTruthy();
	expect(mockNotify).not.toHaveBeenCalled();
});
