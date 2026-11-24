import AppBusy from "@core-ui/AppBusy";
import t from "@ext/localization/locale/translate";
import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import type { ReloadResult, WorkspaceToolsState } from "../../model/types";
import type { ApiResult } from "../api/workspaceToolsApi";
import { WorkspaceToolsReloadConfirm } from "../root/WorkspaceToolsReloadConfirm";
import { answer, toolsState } from "../testUtils/toolsState";
import { useWorkspaceToolsActions } from "./useWorkspaceToolsActions";
import { useWorkspaceToolsStore } from "./useWorkspaceToolsStore";

const mockApi = {
	reload: jest.fn<Promise<ApiResult<ReloadResult>>, [string?]>(),
	getLink: jest.fn<Promise<ApiResult<{ pathname: string } | null>>, [string, string]>(),
	ensure: jest.fn<Promise<ApiResult<WorkspaceToolsState>>, [boolean?]>(),
};
const mockRefreshPage = jest.fn();
const mockToast = jest.fn();

jest.mock("@ext/localization/locale/translate", () => {
	const actual = jest.requireActual("@ext/localization/locale/translate");
	return {
		...actual,
		// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
		__esModule: true,
		default: (key: string, values?: Record<string, string | number>) => actual.default(key, values, "ru"),
		getCurrentLanguage: () => "ru",
	};
});
jest.mock("@core/Api/useRouter", () => ({ useRouter: () => ({ pushPath: jest.fn() }) }));
jest.mock("@core-ui/utils/initGlobalFuncs", () => ({ refreshPage: () => mockRefreshPage() }));
jest.mock("@ui-kit/Toast", () => ({
	...jest.requireActual("@ui-kit/Toast"),
	toast: (...args: unknown[]) => mockToast(...args),
}));
jest.mock("../api/workspaceToolsApi", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	DISABLED_STATE: { enabled: false },
	useWorkspaceToolsApi: () => mockApi,
}));

const asksToConfirm = (unpublished: number | null) => answer<ReloadResult>({ kind: "confirm", unpublished });
const reloaded = answer<ReloadResult>({ kind: "done", state: toolsState({ unpublished: 0 }) });

const startReload = async () => {
	const { result } = renderHook(() => useWorkspaceToolsActions());
	await act(() => result.current.reload());
};

const confirmInDialog = async () => {
	await act(async () => {
		fireEvent.click(screen.getByRole("button", { name: "Загрузить заново" }));
	});
};

beforeEach(() => {
	jest.clearAllMocks();
	act(() => {
		useWorkspaceToolsStore.getState().switchWorkspace(null);
		useWorkspaceToolsStore.getState().setState(null, toolsState({ unpublished: 0 }));
		useWorkspaceToolsStore.getState().setReloadConfirm(null);
	});
	render(<WorkspaceToolsReloadConfirm />);
});

describe("reload of the workspace tools", () => {
	test("asks first when the server counts changes, whatever the client last heard", async () => {
		mockApi.reload.mockResolvedValue(asksToConfirm(2));

		await startReload();

		expect(mockApi.reload).toHaveBeenCalledWith(undefined);
		expect(screen.getByTestId("workspace-tools-reload-confirm").textContent).toContain(
			"Неопубликованные изменения (2) будут потеряны.",
		);
		expect(mockRefreshPage).not.toHaveBeenCalled();
	});

	test("sends the confirmed count, and shows a new count when the server asks again", async () => {
		mockApi.reload.mockResolvedValueOnce(asksToConfirm(2)).mockResolvedValueOnce(asksToConfirm(5));
		await startReload();

		await confirmInDialog();

		expect(mockApi.reload).toHaveBeenLastCalledWith("2");
		expect(screen.getByTestId("workspace-tools-reload-confirm").textContent).toContain("(5)");
		expect(mockRefreshPage).not.toHaveBeenCalled();
	});

	test("says the count is unknown and confirms it as such", async () => {
		mockApi.reload.mockResolvedValueOnce(asksToConfirm(null)).mockResolvedValueOnce(reloaded);
		await startReload();
		expect(screen.getByTestId("workspace-tools-reload-confirm").textContent).toContain(
			"Не удалось посчитать неопубликованные изменения.",
		);

		await confirmInDialog();

		expect(mockApi.reload).toHaveBeenLastCalledWith("unknown");
		expect(screen.queryByTestId("workspace-tools-reload-confirm")).toBeNull();
		expect(mockRefreshPage).toHaveBeenCalledTimes(1);
	});

	test("takes the state and refreshes the page once the server reloaded", async () => {
		mockApi.reload.mockResolvedValue(reloaded);
		act(() => useWorkspaceToolsStore.getState().setState(null, toolsState({ unpublished: 4 })));

		await startReload();

		expect(useWorkspaceToolsStore.getState().state).toEqual(toolsState({ unpublished: 0 }));
		expect(mockRefreshPage).toHaveBeenCalledTimes(1);
	});

	test("leaves the page as it is when the server refused the reload and deleted nothing", async () => {
		const refusal = { kind: "reload" as const, message: "No connection", seq: 7 };
		mockApi.reload.mockResolvedValue(answer<ReloadResult>({ kind: "done", state: toolsState(), refusal }));

		await startReload();

		expect(useWorkspaceToolsStore.getState().refusal).toEqual(refusal);
		expect(mockRefreshPage).not.toHaveBeenCalled();
	});

	test("asks the server only after the edits waiting to be saved are written", async () => {
		mockApi.reload.mockResolvedValue(asksToConfirm(1));
		const edit = AppBusy.hold("save");
		const { result } = renderHook(() => useWorkspaceToolsActions());

		const pending = result.current.reload();
		await act(() => Promise.resolve());
		expect(mockApi.reload).not.toHaveBeenCalled();

		edit.release();
		await act(() => pending);
		expect(mockApi.reload).toHaveBeenCalledTimes(1);
	});
});

describe("the loading toast of a reload", () => {
	const watchLoading = () => {
		const seen: number[] = [];
		const unsubscribe = useWorkspaceToolsStore.subscribe((store) => seen.push(store.loadingCount));
		return { maxLoading: () => Math.max(0, ...seen), unsubscribe };
	};

	test("stays down while the server only counts the changes to lose", async () => {
		mockApi.reload.mockResolvedValue(asksToConfirm(2));
		const loading = watchLoading();

		await startReload();

		expect(loading.maxLoading()).toBe(0);
		loading.unsubscribe();
	});

	test("shows while a confirmed reload runs", async () => {
		mockApi.reload.mockResolvedValueOnce(asksToConfirm(2)).mockResolvedValueOnce(reloaded);
		await startReload();
		const loading = watchLoading();

		await confirmInDialog();

		expect(loading.maxLoading()).toBe(1);
		expect(useWorkspaceToolsStore.getState().loadingCount).toBe(0);
		loading.unsubscribe();
	});

	test("shows once an unconfirmed request turns out to be reloading", async () => {
		jest.useFakeTimers();
		let finish: (value: ApiResult<ReloadResult>) => void;
		mockApi.reload.mockReturnValue(new Promise((resolve) => (finish = resolve)));
		const { result } = renderHook(() => useWorkspaceToolsActions());

		let pending: Promise<void>;
		await act(async () => {
			pending = result.current.reload();
		});
		expect(useWorkspaceToolsStore.getState().loadingCount).toBe(0);

		act(() => jest.advanceTimersByTime(400));
		expect(useWorkspaceToolsStore.getState().loadingCount).toBe(1);

		await act(async () => {
			finish(reloaded);
			await pending;
		});
		expect(useWorkspaceToolsStore.getState().loadingCount).toBe(0);
		jest.useRealTimers();
	});
});

describe("a way into the tools that leads nowhere", () => {
	const openMissingTool = async (state: WorkspaceToolsState) => {
		act(() => useWorkspaceToolsStore.getState().setState(null, state));
		mockApi.getLink.mockResolvedValue(answer(null));
		mockApi.ensure.mockResolvedValue(answer(state));
		const { result } = renderHook(() => useWorkspaceToolsActions());
		await act(() => result.current.openTool("fragment", "gone"));
	};

	test("says so in a toast when the only error is a failed update, which the dialog does not show", async () => {
		const failedUpdate = { kind: "fetch" as const, message: "offline", seq: 3 };
		act(() => useWorkspaceToolsStore.getState().dismissError(3));

		await openMissingTool(toolsState({ error: failedUpdate }));

		expect(mockToast).toHaveBeenCalledWith(t("workspace-tools.open.not-loaded"), { status: "info" });
		expect(useWorkspaceToolsStore.getState().dismissedErrorSeq).toBe(3);
	});

	test("shows the dialog again for an error it shows", async () => {
		act(() => useWorkspaceToolsStore.getState().dismissError(4));

		await openMissingTool(toolsState({ status: "error", error: { kind: "read", message: "broken", seq: 4 } }));

		expect(useWorkspaceToolsStore.getState().dismissedErrorSeq).toBeNull();
		expect(mockToast).not.toHaveBeenCalled();
	});
});
