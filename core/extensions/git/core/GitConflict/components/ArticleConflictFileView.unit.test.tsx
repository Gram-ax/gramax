import type { FileConflict } from "@app/commands/versionControl/mergeConflict/getFileConflict";
import ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import FetchService from "@core-ui/ApiServices/FetchService";
import { LfsPointerError } from "@core-ui/ContextServices/ResourceService/errors";
import { getNoParentResource } from "@core-ui/ContextServices/ResourceService/utils/utils";
import ArticleViewService from "@core-ui/ContextServices/views/articleView/ArticleViewService";
import { RequestStatus } from "@core-ui/hooks/useApi";
import { ApiUrlCreatorStoreProvider } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import ArticleConflictFileView from "@ext/git/core/GitConflict/components/ArticleConflictFileView";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";

const mockUseApi = jest.fn();

jest.mock("@core-ui/hooks/useApi", () => ({
	RequestStatus: { Error: 3, Init: 0, Loading: 1, Ready: 2 },
	useApi: (...args: unknown[]) => mockUseApi(...args),
}));

jest.mock("@core-ui/ContextServices/ResourceService/utils/utils", () => ({
	getNoParentResource: jest.fn(),
}));

jest.mock("@core-ui/ApiServices/FetchService", () =>
	Object.defineProperty({ default: { fetch: jest.fn(async () => ({ ok: true })) } }, "__esModule", { value: true }),
);

jest.mock("@core-ui/ContextServices/views/articleView/ArticleViewService", () =>
	Object.defineProperty({ default: { setDefaultView: jest.fn() } }, "__esModule", { value: true }),
);

jest.mock("@ui-kit/Loader", () => ({
	Loader: ({ size }: { size?: string }) => <div data-size={size} data-testid="conflict-loader" />,
}));

const conflictData: FileConflict = {
	incoming: { oid: "bbbbbbb", size: 4096 },
	incomingCommit: {
		authorEmail: "incoming@example.com",
		authorName: "Incoming Author",
		oid: "commit-1",
		timestamp: 1_789_718_400,
	},
	isBinary: true,
	mine: { oid: "aaaaaaa", size: 2048 },
	path: "assets/logo.png",
};

const renderView = (props: Parameters<typeof ArticleConflictFileView>[0], api = new ApiUrlCreator("/", "docs")) =>
	render(
		<TooltipProvider>
			<ApiUrlCreatorStoreProvider value={api}>
				<ArticleConflictFileView {...props} />
			</ApiUrlCreatorStoreProvider>
		</TooltipProvider>,
	);

describe("ArticleConflictFileView", () => {
	const originalCreateObjectURL = URL.createObjectURL;
	const originalRevokeObjectURL = URL.revokeObjectURL;

	beforeEach(() => {
		jest.clearAllMocks();
		let counter = 0;
		URL.createObjectURL = jest.fn(() => `blob:conflict-${++counter}`);
		URL.revokeObjectURL = jest.fn();
		(FetchService.fetch as jest.Mock).mockResolvedValue({ ok: true });
	});

	afterAll(() => {
		URL.createObjectURL = originalCreateObjectURL;
		URL.revokeObjectURL = originalRevokeObjectURL;
	});

	test("renders centered loader while loading without data", () => {
		mockUseApi.mockReturnValue({ data: null, status: RequestStatus.Loading });

		renderView({ path: "assets/logo.png" });

		expect(screen.getByTestId("conflict-loader")).toBeTruthy();
	});

	test("renders fallback message when loading completes with no data", () => {
		mockUseApi.mockReturnValue({ data: null, status: RequestStatus.Ready });

		renderView({ path: "assets/logo.png" });

		expect(screen.getByText("assets/logo.png")).toBeTruthy();
		expect(screen.getByText("Conflict versions are unavailable. Cancel the merge and try again.")).toBeTruthy();
	});

	test("uses custom onResolve without calling resolveFileConflict API", async () => {
		mockUseApi.mockReturnValue({ data: conflictData, status: RequestStatus.Ready });
		const onResolve = jest.fn();

		renderView({ onResolve, path: "assets/logo.png", selectedSide: "mine" });

		expect(screen.getByRole("button", { name: "Take my version" }).getAttribute("aria-pressed")).toBe("true");

		fireEvent.click(screen.getByRole("button", { name: "Take the repository version" }));

		await waitFor(() => expect(onResolve).toHaveBeenCalledWith("incoming"));
		expect(FetchService.fetch).not.toHaveBeenCalled();
		expect(ArticleViewService.setDefaultView).not.toHaveBeenCalled();
	});

	test("falls back to resolveFileConflict API and default view when onResolve is omitted", async () => {
		mockUseApi.mockReturnValue({ data: conflictData, status: RequestStatus.Ready });

		renderView({ path: "assets/logo.png" });

		fireEvent.click(screen.getByRole("button", { name: "Take my version" }));

		await waitFor(() => expect(FetchService.fetch).toHaveBeenCalledTimes(1));
		expect(ArticleViewService.setDefaultView).toHaveBeenCalledTimes(1);
	});

	test("shows button loader and disables both actions while resolveFileConflict is pending", async () => {
		mockUseApi.mockReturnValue({ data: conflictData, status: RequestStatus.Ready });
		let resolveRequest!: (value: { ok: boolean }) => void;
		(FetchService.fetch as jest.Mock).mockImplementationOnce(
			() =>
				new Promise((resolve) => {
					resolveRequest = resolve;
				}),
		);

		renderView({ path: "assets/logo.png" });

		const mineButton = screen.getByRole("button", { name: "Take my version" }) as HTMLButtonElement;
		const incomingButton = screen.getByRole("button", { name: "Take the repository version" }) as HTMLButtonElement;

		fireEvent.click(mineButton);

		await waitFor(() => expect(mineButton.disabled).toBe(true));
		expect(incomingButton.disabled).toBe(true);
		expect(screen.getByTestId("conflict-loader").getAttribute("data-size")).toBe("sm");

		fireEvent.click(mineButton);
		expect(FetchService.fetch).toHaveBeenCalledTimes(1);

		resolveRequest({ ok: true });
		await waitFor(() => expect(ArticleViewService.setDefaultView).toHaveBeenCalledTimes(1));
	});

	test("loads scoped image sides via ResourceService getNoParentResource and falls back on error", async () => {
		const data: FileConflict = {
			incoming: { oid: "inc-oid", path: "dir/pic.png", scope: { commit: "inc-commit" }, size: 4096 },
			incomingCommit: {
				authorEmail: "inc@example.com",
				authorName: "Incoming Author",
				oid: "inc-commit",
				timestamp: 1_789_718_400,
			},
			isBinary: true,
			mine: { oid: "mine-oid", path: "dir/pic.png", scope: { commit: "stash-commit" }, size: 2048 },
			path: "dir/pic.png",
		};
		mockUseApi.mockReturnValue({ data, status: RequestStatus.Ready });

		const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
		const getNoParentMock = jest.mocked(getNoParentResource);
		getNoParentMock.mockImplementation(async (path, scopedApi) => {
			if (scopedApi.catalogName === "docs:commit-stash-commit") return { buffer: pngBytes };
			return { error: new LfsPointerError(path.value) };
		});

		const { unmount } = renderView({ path: "dir/pic.png" });

		await waitFor(() => {
			const imgs = screen.getAllByRole("img") as HTMLImageElement[];
			expect(imgs).toHaveLength(1);
			expect(imgs[0].src).toBe("blob:conflict-1");
			expect(screen.getByText("Preview unavailable")).toBeTruthy();
		});

		const calledCatalogs = getNoParentMock.mock.calls.map(([, scopedApi]) => scopedApi.catalogName);
		expect(calledCatalogs).toEqual(["docs:commit-stash-commit", "docs:commit-inc-commit"]);

		unmount();
		expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:conflict-1");
	});

	test("keeps conflict view open when resolveFileConflict fails and closes it when ok", async () => {
		const data: FileConflict = {
			incoming: { oid: "inc-oid", size: 4096 },
			incomingCommit: {
				authorEmail: "inc@example.com",
				authorName: "Incoming Author",
				oid: "inc-commit",
				timestamp: 1_789_718_400,
			},
			isBinary: true,
			mine: { oid: "mine-oid", size: 2048 },
			path: "dir/archive.bin",
		};
		mockUseApi.mockReturnValue({ data, status: RequestStatus.Ready });

		const fetchMock = FetchService.fetch as jest.Mock;
		fetchMock.mockResolvedValueOnce({ ok: false }).mockResolvedValueOnce({ ok: true });

		renderView({ path: "dir/archive.bin" });

		const incomingBtn = screen.getByRole("button", { name: "Take the repository version" });
		fireEvent.click(incomingBtn);
		await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
		expect(ArticleViewService.setDefaultView).not.toHaveBeenCalled();

		fireEvent.click(incomingBtn);
		await waitFor(() => expect(ArticleViewService.setDefaultView).toHaveBeenCalledTimes(1));
	});

	test("stays in loading state instead of flashing unavailable when effect re-runs for same requestKey", async () => {
		const data: FileConflict = {
			incoming: null,
			incomingCommit: {
				authorEmail: "inc@example.com",
				authorName: "Incoming Author",
				oid: "inc-commit",
				timestamp: 1_789_718_400,
			},
			isBinary: true,
			mine: { oid: "mine-oid", path: "dir/pic.png", scope: { commit: "stash-commit" }, size: 2048 },
			path: "dir/pic.png",
		};
		mockUseApi.mockReturnValue({ data, status: RequestStatus.Ready });

		const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
		let resolveSecond!: (value: { buffer: Buffer }) => void;
		const getNoParentMock = jest.mocked(getNoParentResource);
		getNoParentMock
			.mockResolvedValueOnce({ buffer: pngBytes })
			.mockImplementationOnce(() => new Promise((resolve) => (resolveSecond = resolve)));

		const firstApi = new ApiUrlCreator("/", "docs", "docs/a.md");
		const secondApi = new ApiUrlCreator("/", "docs", "docs/b.md");
		const { rerender } = renderView({ path: "dir/pic.png" }, firstApi);

		await waitFor(() => {
			expect((screen.getByRole("img") as HTMLImageElement).src).toBe("blob:conflict-1");
		});

		rerender(
			<TooltipProvider>
				<ApiUrlCreatorStoreProvider value={secondApi}>
					<ArticleConflictFileView path="dir/pic.png" />
				</ApiUrlCreatorStoreProvider>
			</TooltipProvider>,
		);

		await waitFor(() => expect(getNoParentMock).toHaveBeenCalledTimes(2));
		expect(screen.queryByText("Preview unavailable")).toBeNull();

		resolveSecond({ buffer: pngBytes });
		await waitFor(() => {
			expect((screen.getByRole("img") as HTMLImageElement).src).toBe("blob:conflict-2");
		});
	});
});
