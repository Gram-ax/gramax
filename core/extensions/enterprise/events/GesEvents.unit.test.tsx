import * as executionEnvironment from "@app/resolveModule/env";
import { useAvailableCatalogsStore } from "@components/HomePage/AvailableCatalogs/availableCatalogsStore";
import { useAvailableCatalogsContext } from "@components/HomePage/AvailableCatalogs/useAvailableCatalogsContext";
import ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import FetchService from "@core-ui/ApiServices/FetchService";
import type FetchResponse from "@core-ui/ApiServices/Types/FetchResponse";
import { ApiUrlCreatorStoreProvider } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { refreshPage } from "@core-ui/utils/initGlobalFuncs";
import { gesEventsSocket } from "@ext/enterprise/events/socket/GesEventsSocket";
import { act, render } from "@testing-library/react";
import { GesEvents } from "./GesEvents";

jest.mock("@core-ui/utils/initGlobalFuncs", () => ({ refreshPage: jest.fn() }));
jest.mock("@ext/errorHandlers/client/ErrorConfirmService", () => ({ notify: jest.fn() }));
jest.mock("@ext/enterprise/events/socket/gesEventsSocketStore", () => ({
	useGesEventsSocketStore: { getState: () => ({ connect: jest.fn() }) },
}));
jest.mock("@components/HomePage/AvailableCatalogs/useAvailableCatalogsContext", () => ({
	useAvailableCatalogsContext: jest.fn(),
}));
jest.mock("@ext/enterprise/events/socket/useGesSocketCredentials", () => ({
	useGesSocketCredentials: () => ({}),
}));
jest.mock("@core-ui/ContextServices/WorkspaceAssetsService", () => ({
	value: () => ({ refreshStyle: jest.fn(), refreshHomeLogo: jest.fn() }),
}));
jest.mock("@ext/enterprise/events/socket/GesEventsSocket", () => ({
	INVALIDATE_EVENT: "invalidate",
	gesEventsSocket: { on: jest.fn(), off: jest.fn() },
}));

const App = ({ api }: { api: ApiUrlCreator }) => (
	<ApiUrlCreatorStoreProvider value={api}>
		<GesEvents />
	</ApiUrlCreatorStoreProvider>
);

const invalidate = async (scopes: string[]) => {
	const listener = jest.mocked(gesEventsSocket.on).mock.calls[0][1] as (scopes: string[]) => void;
	await act(async () => {
		listener(scopes);
		jest.runOnlyPendingTimers();
	});
};

describe("GES available catalogs invalidation", () => {
	beforeEach(() => {
		jest.spyOn(executionEnvironment, "getExecutingEnvironment").mockReturnValue("web");
		jest.useFakeTimers();
		jest.mocked(gesEventsSocket.on).mockClear();
		jest.mocked(refreshPage).mockReset();
		jest.mocked(useAvailableCatalogsContext).mockReturnValue("account-a");
		jest.spyOn(useAvailableCatalogsStore.getState(), "load").mockResolvedValue(true);
	});

	afterEach(() => {
		jest.restoreAllMocks();
		jest.useRealTimers();
	});

	test("uses the existing loader in the background and refreshes changed page data", async () => {
		const api = new ApiUrlCreator("/current");
		render(<App api={api} />);
		await invalidate(["catalogs"]);
		expect(useAvailableCatalogsStore.getState().load).toHaveBeenCalledWith(api, {
			background: true,
			refreshPage: false,
			contextKey: "account-a",
		});
		expect(refreshPage).toHaveBeenCalledTimes(1);
	});

	test("reads the current account and API after an awaited permissions update", async () => {
		let release: (response: FetchResponse<{ changed: boolean }>) => void;
		jest.spyOn(FetchService, "fetchInBackground").mockReturnValueOnce(
			new Promise((resolve) => (release = resolve)),
		);
		const view = render(<App api={new ApiUrlCreator("/old")} />);
		await invalidate(["permissions"]);
		expect(useAvailableCatalogsStore.getState().load).not.toHaveBeenCalled();
		jest.mocked(useAvailableCatalogsContext).mockReturnValue("account-b");
		const api = new ApiUrlCreator("/new");
		view.rerender(<App api={api} />);
		await act(async () => {
			release({ ok: true, json: async () => ({ changed: false }) } as FetchResponse<{ changed: boolean }>);
		});
		expect(useAvailableCatalogsStore.getState().load).toHaveBeenCalledWith(api, {
			background: true,
			refreshPage: false,
			contextKey: "account-b",
		});
	});

	test("does not revive an old account after signing out during a permissions update", async () => {
		let release: (response: FetchResponse<{ changed: boolean }>) => void;
		jest.spyOn(FetchService, "fetchInBackground").mockReturnValueOnce(
			new Promise((resolve) => (release = resolve)),
		);
		const api = new ApiUrlCreator("");
		const view = render(<App api={api} />);
		await invalidate(["permissions"]);
		jest.mocked(useAvailableCatalogsContext).mockReturnValue(undefined);
		view.rerender(<App api={api} />);
		await act(async () => {
			release({ ok: true, json: async () => ({ changed: false }) } as FetchResponse<{ changed: boolean }>);
		});
		expect(useAvailableCatalogsStore.getState().load).not.toHaveBeenCalled();
		expect(refreshPage).not.toHaveBeenCalled();
	});
});
