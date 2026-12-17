import type { PageProps } from "@components/Pages/models/Pages";
import ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import FetchService from "@core-ui/ApiServices/FetchService";
import type FetchResponse from "@core-ui/ApiServices/Types/FetchResponse";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import { SourceDataContext } from "@core-ui/ContextServices/SourceDataService";
import WorkspaceService from "@core-ui/ContextServices/Workspace";
import { ApiUrlCreatorStoreProvider } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { refreshPage } from "@core-ui/utils/initGlobalFuncs";
import type GitLabSourceData from "@ext/git/core/model/GitLabSourceData.schema";
import SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { useAvailableCatalogsStore } from "./availableCatalogsStore";
import { useAvailableCatalogsStatus } from "./useAvailableCatalogsStatus";
import { useLoadAvailableCatalogs } from "./useLoadAvailableCatalogs";

jest.mock("@core-ui/utils/initGlobalFuncs", () => ({ refreshPage: jest.fn() }));

const apiUrlCreator = new ApiUrlCreator("");
const response = (status = "ok", changed = false) =>
	({ ok: true, json: async () => ({ status, changed }) }) as FetchResponse;

interface HomeProps {
	workspace?: string;
	gesUrl?: string;
	token?: string;
	mail?: string;
	cloud?: boolean;
	logged?: boolean;
}

const HomePage = () => {
	const loading = useLoadAvailableCatalogs();
	const status = useAvailableCatalogsStatus();
	return (
		<>
			<div>{loading ? "waiting" : "ready"}</div>
			<div>{status?.kind}</div>
			<button onClick={status?.retry?.run} type="button">
				retry
			</button>
		</>
	);
};

const Home = ({
	workspace = "/data",
	gesUrl = "https://ges.example.test",
	token = "token-a",
	mail = "a@example.test",
	cloud = false,
	logged = true,
}: HomeProps) => {
	const pageProps = {
		context: {
			isLogged: logged,
			user: { info: { mail }, isGuest: !logged },
			conf: { enterpriseCloud: cloud ? { enabled: true, url: gesUrl } : {} },
			workspace: {
				current: workspace,
				workspaces: [{ path: workspace, name: "Demo", enterprise: { gesUrl } }],
			},
		},
	} as unknown as PageProps;
	const sources = [
		{
			sourceType: SourceType.gitLab,
			domain: new URL(gesUrl || "https://ges.example.test").hostname,
			token,
			userEmail: mail,
			userName: "Demo",
		},
	] as GitLabSourceData[];
	return (
		<PageDataContextService.Init pageProps={pageProps}>
			<WorkspaceService.Init pageProps={pageProps}>
				<SourceDataContext.Provider value={sources}>
					<ApiUrlCreatorStoreProvider value={apiUrlCreator}>
						<HomePage />
					</ApiUrlCreatorStoreProvider>
				</SourceDataContext.Provider>
			</WorkspaceService.Init>
		</PageDataContextService.Init>
	);
};

const renderHome = async (props: HomeProps = {}) => {
	let view: ReturnType<typeof render>;
	await act(async () => {
		view = render(<Home {...props} />);
	});
	return view;
};

const deferResponse = () => {
	let release: (res: FetchResponse) => void;
	jest.spyOn(FetchService, "fetch").mockReturnValueOnce(new Promise((resolve) => (release = resolve)));
	return async (status = "ok", changed = false) => {
		await act(async () => {
			release(response(status, changed));
		});
	};
};

describe("The home page of a workspace with GES", () => {
	beforeEach(() => {
		useAvailableCatalogsStore.setState({ status: "idle", isRequestPending: false, contextKey: undefined });
		jest.mocked(refreshPage).mockReset();
		jest.spyOn(FetchService, "fetch").mockResolvedValue(response());
	});

	afterEach(() => jest.restoreAllMocks());

	test("shows the first request and refreshes the page after a changed list", async () => {
		const finish = deferResponse();
		await renderHome();
		expect(screen.getByText("waiting")).toBeTruthy();
		expect(screen.getByText("loading")).toBeTruthy();
		await finish("ok", true);
		expect(FetchService.fetch).toHaveBeenCalledTimes(1);
		const [url] = jest.mocked(FetchService.fetch).mock.calls[0];
		expect(url.toString()).toContain("api/enterprise/refreshAvailableCatalogs");
		expect(screen.getByText("ready")).toBeTruthy();
		expect(refreshPage).toHaveBeenCalled();
	});

	test.each(["ok", "error"])("does not flash loading on return to the home page after %s", async (status) => {
		jest.mocked(FetchService.fetch).mockResolvedValue(response(status));
		const first = await renderHome();
		first.unmount();
		const statuses: string[] = [];
		const unsubscribe = useAvailableCatalogsStore.subscribe((state) => statuses.push(state.status));
		const finish = deferResponse();
		await renderHome();
		expect(screen.getByText("ready")).toBeTruthy();
		expect(screen.queryByText("loading")).toBeNull();
		if (status === "error") expect(screen.getByText("error")).toBeTruthy();
		await finish();
		unsubscribe();
		expect(statuses).not.toContain("loading");
		expect(screen.queryByText("error")).toBeNull();
	});

	test("shows loading for a manual retry after returning to the home page", async () => {
		jest.mocked(FetchService.fetch).mockResolvedValue(response("error"));
		const first = await renderHome();
		first.unmount();
		await renderHome();
		const finish = deferResponse();
		await act(async () => {
			fireEvent.click(screen.getByRole("button", { name: "retry" }));
		});
		expect(screen.getByText("loading")).toBeTruthy();
		await finish();
		expect(screen.getByText("ready")).toBeTruthy();
	});

	test.each<[string, HomeProps]>([
		["workspace on the same GES", { workspace: "/other" }],
		["GES server", { gesUrl: "https://other.example.test" }],
		["GES account", { token: "token-b" }],
	])("starts a new load and drops the previous error on changing %s", async (_, props) => {
		jest.mocked(FetchService.fetch).mockResolvedValue(response("error"));
		const view = await renderHome();
		const previousContext = useAvailableCatalogsStore.getState().contextKey;
		const finish = deferResponse();
		await act(async () => {
			view.rerender(<Home {...props} />);
		});
		expect(useAvailableCatalogsStore.getState().contextKey).not.toBe(previousContext);
		expect(screen.queryByText("error")).toBeNull();
		expect(screen.getByText("loading")).toBeTruthy();
		await finish();
		expect(screen.getByText("ready")).toBeTruthy();
	});

	test("reloads on a GES Cloud account change without changing the server or workspace", async () => {
		const view = await renderHome({ cloud: true });
		const previousContext = useAvailableCatalogsStore.getState().contextKey;
		const finish = deferResponse();
		await act(async () => {
			view.rerender(<Home cloud mail="b@example.test" />);
		});
		expect(useAvailableCatalogsStore.getState().contextKey).not.toBe(previousContext);
		expect(screen.getByText("loading")).toBeTruthy();
		await finish();
		expect(screen.getByText("ready")).toBeTruthy();
	});

	test("hides the previous error in a workspace without GES", async () => {
		jest.mocked(FetchService.fetch).mockResolvedValue(response("error"));
		const view = await renderHome();
		await act(async () => {
			view.rerender(<Home gesUrl="" workspace="/local" />);
		});
		expect(screen.getByText("ready")).toBeTruthy();
		expect(screen.queryByText("error")).toBeNull();
		expect(FetchService.fetch).toHaveBeenCalledTimes(1);
	});

	test.each([false, true])("clears the indicator on sign out (cloud: %s)", async (cloud) => {
		jest.mocked(FetchService.fetch).mockResolvedValue(response("error"));
		const view = await renderHome({ cloud });
		await act(async () => {
			view.rerender(<Home cloud={cloud} logged={false} token="" />);
		});
		expect(screen.getByText("ready")).toBeTruthy();
		expect(screen.queryByText("error")).toBeNull();
		expect(screen.queryByText("loading")).toBeNull();
		expect(FetchService.fetch).toHaveBeenCalledTimes(1);
	});

	test("waits for GES credentials before starting the first request", async () => {
		const view = await renderHome({ token: "" });
		expect(FetchService.fetch).not.toHaveBeenCalled();
		const finish = deferResponse();
		await act(async () => {
			view.rerender(<Home />);
		});
		expect(screen.getByText("loading")).toBeTruthy();
		await finish();
		expect(screen.getByText("ready")).toBeTruthy();
	});

	test("waits for the new account when an old account request finishes late", async () => {
		const finishOld = deferResponse();
		const view = await renderHome();
		const finishNew = deferResponse();
		await act(async () => {
			view.rerender(<Home token="token-b" />);
		});
		expect(FetchService.fetch).toHaveBeenCalledTimes(1);
		await finishOld("error", true);
		expect(screen.getByText("loading")).toBeTruthy();
		expect(screen.queryByText("error")).toBeNull();
		expect(refreshPage).not.toHaveBeenCalled();
		expect(FetchService.fetch).toHaveBeenCalledTimes(2);
		await finishNew();
		expect(screen.getByText("ready")).toBeTruthy();
	});

	test("ignores a late response after leaving GES or signing out", async () => {
		const finish = deferResponse();
		const view = await renderHome();
		await act(async () => {
			view.rerender(<Home gesUrl="" logged={false} token="" />);
		});
		await finish("error", true);
		expect(screen.getByText("ready")).toBeTruthy();
		expect(screen.queryByText("error")).toBeNull();
		expect(useAvailableCatalogsStore.getState().status).toBe("idle");
		expect(refreshPage).not.toHaveBeenCalled();
	});
});
