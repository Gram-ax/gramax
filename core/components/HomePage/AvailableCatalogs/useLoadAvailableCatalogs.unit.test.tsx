import type { PageProps } from "@components/Pages/models/Pages";
import ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import FetchService from "@core-ui/ApiServices/FetchService";
import type FetchResponse from "@core-ui/ApiServices/Types/FetchResponse";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import WorkspaceService from "@core-ui/ContextServices/Workspace";
import { ApiUrlCreatorStoreProvider } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { refreshPage } from "@core-ui/utils/initGlobalFuncs";
import { act, render } from "@testing-library/react";
import { useAvailableCatalogsStore } from "./availableCatalogsStore";
import { useLoadAvailableCatalogs } from "./useLoadAvailableCatalogs";

jest.mock("@core-ui/utils/initGlobalFuncs", () => ({ refreshPage: jest.fn() }));

const pageProps = {
	context: {
		conf: { enterpriseCloud: {} },
		workspace: {
			current: "/data",
			workspaces: [{ path: "/data", name: "Demo", enterprise: { gesUrl: "https://ges.example.test" } }],
		},
	},
} as unknown as PageProps;

const HomePage = () => {
	useLoadAvailableCatalogs();
	return null;
};

const renderHomePage = async () => {
	await act(async () => {
		render(
			<PageDataContextService.Init pageProps={pageProps}>
				<WorkspaceService.Init pageProps={pageProps}>
					<ApiUrlCreatorStoreProvider value={new ApiUrlCreator("")}>
						<HomePage />
					</ApiUrlCreatorStoreProvider>
				</WorkspaceService.Init>
			</PageDataContextService.Init>,
		);
	});
};

describe("The home page of a workspace with GES", () => {
	beforeEach(() => {
		useAvailableCatalogsStore.setState({ status: "idle" });
		jest.spyOn(FetchService, "fetch").mockResolvedValue({
			ok: true,
			json: async () => ({ status: "ok", changed: true }),
		} as FetchResponse);
	});

	afterEach(() => jest.restoreAllMocks());

	// The store once read useApiUrlCreator() — a useContext — from inside its async action. Outside a
	// render React throws there, the store swallowed it as "error", and no request ever left the browser.
	test("asks the server for the catalogs GES offers once it is on screen", async () => {
		await renderHomePage();

		expect(FetchService.fetch).toHaveBeenCalledTimes(1);
		const [url] = (FetchService.fetch as jest.Mock).mock.calls[0];
		expect(url.toString()).toContain("api/enterprise/refreshAvailableCatalogs");
		expect(useAvailableCatalogsStore.getState().status).toBe("ok");
		expect(refreshPage).toHaveBeenCalled();
	});
});
