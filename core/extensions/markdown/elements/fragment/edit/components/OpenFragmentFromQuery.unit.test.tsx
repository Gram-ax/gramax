import type PageDataContext from "@core/Context/PageDataContext";
import ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import { ApiUrlCreatorStoreProvider } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import FragmentService from "@ext/markdown/elements/fragment/edit/components/Tab/FragmentService";
import { render, waitFor } from "@testing-library/react";
import { OpenFragmentFromQuery } from "./OpenFragmentFromQuery";

const mockPushQuery = jest.fn();
const mockRouter = { query: {} as Record<string, string>, pushQuery: mockPushQuery };

jest.mock("@core/Api/useRouter", () => ({ useRouter: () => mockRouter }));

const fragment = { id: "pvr", title: "Вертикальные клеммы" };
const pageData = { isLogged: true, conf: { basePath: "", isReadOnly: false } } as PageDataContext;

const openCatalogWith = (query: Record<string, string>) => {
	mockRouter.query = query;
	const fetchMock = jest.fn(async () => ({ ok: true, status: 200, json: async () => [fragment] }));
	global.fetch = fetchMock as never;
	const openItem = jest.spyOn(FragmentService, "openItem").mockImplementation(() => undefined);
	render(
		<PageDataContextService.Provider value={pageData}>
			<ApiUrlCreatorStoreProvider value={new ApiUrlCreator("", "docs")}>
				<OpenFragmentFromQuery />
			</ApiUrlCreatorStoreProvider>
		</PageDataContextService.Provider>,
	);
	return { openItem, fetchMock };
};

beforeEach(() => mockPushQuery.mockClear());
afterEach(() => jest.restoreAllMocks());

describe("a catalog opened with a fragment in its address", () => {
	test("opens that fragment and drops it from the address", async () => {
		const { openItem } = openCatalogWith({ mode: "edit", openFragment: "pvr" });

		await waitFor(() => expect(openItem).toHaveBeenCalledWith(fragment));
		expect(mockPushQuery).toHaveBeenCalledWith({ mode: "edit" });
	});

	test("asks for a fragment it does not have and opens nothing", async () => {
		const { openItem, fetchMock } = openCatalogWith({ openFragment: "missing" });

		await waitFor(() => expect(mockPushQuery).toHaveBeenCalledWith({}));
		await waitFor(() => expect(fetchMock).toHaveBeenCalled());
		expect(openItem).not.toHaveBeenCalled();
	});

	test("without a fragment in the address asks nothing", () => {
		const { fetchMock } = openCatalogWith({ mode: "edit" });

		expect(fetchMock).not.toHaveBeenCalled();
		expect(mockPushQuery).not.toHaveBeenCalled();
	});
});
