import ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import FetchService from "@core-ui/ApiServices/FetchService";
import type FetchResponse from "@core-ui/ApiServices/Types/FetchResponse";
import { ApiUrlCreatorStoreProvider } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { useAvailableCatalogsStore } from "./availableCatalogsStore";
import { useAvailableCatalogsStatus } from "./useAvailableCatalogsStatus";

jest.mock("@core-ui/utils/initGlobalFuncs", () => ({ refreshPage: jest.fn() }));
jest.mock("./useAvailableCatalogsContext", () => ({ useAvailableCatalogsContext: () => "test-context" }));

const RetryButton = () => {
	const status = useAvailableCatalogsStatus();
	return (
		<button onClick={status?.retry?.run} type="button">
			retry
		</button>
	);
};

describe("The available catalogs error", () => {
	beforeEach(() => {
		useAvailableCatalogsStore.setState({ status: "error", contextKey: "test-context", isRequestPending: false });
		jest.spyOn(FetchService, "fetch").mockResolvedValue({
			ok: true,
			json: async () => ({ status: "ok", changed: false }),
		} as FetchResponse);
	});

	afterEach(() => jest.restoreAllMocks());

	// The retry once read useApiUrlCreator() — a useContext — inside the click handler. React threw there,
	// and the request never left the browser.
	test("asks the server for the catalogs again when the user retries", async () => {
		render(
			<ApiUrlCreatorStoreProvider value={new ApiUrlCreator("")}>
				<RetryButton />
			</ApiUrlCreatorStoreProvider>,
		);

		await act(async () => {
			fireEvent.click(screen.getByText("retry"));
		});

		expect(FetchService.fetch).toHaveBeenCalledTimes(1);
		const [url] = (FetchService.fetch as jest.Mock).mock.calls[0];
		expect(url.toString()).toContain("api/enterprise/refreshAvailableCatalogs");
		expect(useAvailableCatalogsStore.getState().status).toBe("ok");
	});
});
