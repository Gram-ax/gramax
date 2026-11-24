import { act, renderHook } from "@testing-library/react";
import type { WorkspaceToolsState } from "../../model/types";
import type { ApiResult } from "../api/workspaceToolsApi";
import { answer, toolsState } from "../testUtils/toolsState";
import { useWorkspaceToolsActions } from "./useWorkspaceToolsActions";
import { useWorkspaceToolsStore } from "./useWorkspaceToolsStore";

const mockApi = {
	ensure: jest.fn<Promise<ApiResult<WorkspaceToolsState>>, []>(),
	getState: jest.fn<Promise<ApiResult<WorkspaceToolsState>>, []>(),
};

jest.mock("@core/Api/useRouter", () => ({ useRouter: () => ({ pushPath: jest.fn() }) }));
jest.mock("../api/workspaceToolsApi", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	DISABLED_STATE: { enabled: false },
	useWorkspaceToolsApi: () => mockApi,
}));

const deferred = <T>() => {
	let resolve: (value: T) => void;
	const promise = new Promise<T>((done) => {
		resolve = done;
	});
	return { promise, resolve };
};

const stateOfA = toolsState({ catalogName: "tools-a", status: "cloning", onDisk: false });
const stateOfB = toolsState({ catalogName: "tools-b" });

describe("an answer about a workspace that is no longer current", () => {
	test("does not overwrite the new workspace's state, nor keep it loading", async () => {
		act(() => useWorkspaceToolsStore.getState().switchWorkspace("A"));
		const cloneOfA = deferred<ApiResult<WorkspaceToolsState>>();
		mockApi.ensure.mockReturnValue(cloneOfA.promise);
		mockApi.getState.mockResolvedValue(answer(stateOfB));
		const { result } = renderHook(() => useWorkspaceToolsActions());

		let ensured: Promise<WorkspaceToolsState | null>;
		act(() => {
			ensured = result.current.ensure();
		});
		expect(useWorkspaceToolsStore.getState().loadingCount).toBe(1);

		act(() => useWorkspaceToolsStore.getState().switchWorkspace("B"));
		await act(() => result.current.refresh());
		expect(useWorkspaceToolsStore.getState().loadingCount).toBe(0);

		cloneOfA.resolve(
			answer({ ...stateOfA, status: "error", error: { kind: "clone", message: "A failed", seq: 1 } }),
		);
		await act(async () => {
			expect(await ensured).toBeNull();
		});

		expect(useWorkspaceToolsStore.getState().state).toEqual(stateOfB);
		expect(useWorkspaceToolsStore.getState().loadingCount).toBe(0);
	});

	test("switching the workspace starts from a clean state", () => {
		act(() => {
			useWorkspaceToolsStore.getState().switchWorkspace("A");
			useWorkspaceToolsStore.getState().setState("A", stateOfA);
			useWorkspaceToolsStore.getState().dismissError(3);
			useWorkspaceToolsStore.getState().switchWorkspace("B");
		});

		expect(useWorkspaceToolsStore.getState().state).toEqual({ enabled: false });
		expect(useWorkspaceToolsStore.getState().dismissedErrorSeq).toBeNull();
	});
});

describe("a request that failed", () => {
	test("leaves the state as it was instead of turning the feature off", async () => {
		act(() => {
			useWorkspaceToolsStore.getState().switchWorkspace("A");
			useWorkspaceToolsStore.getState().setState("A", stateOfB);
		});
		mockApi.getState.mockResolvedValue({ ok: false });
		const { result } = renderHook(() => useWorkspaceToolsActions());

		await act(async () => {
			expect(await result.current.refresh()).toBeNull();
		});
		expect(useWorkspaceToolsStore.getState().state).toEqual(stateOfB);
	});
});
