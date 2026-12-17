import { emitApiEvent } from "@core-ui/hooks/useApi";
import { configureWorkspacePermission } from "@ext/security/logic/Permission/Permissions";
import { act, fireEvent, render, renderHook, screen, within } from "@testing-library/react";
import type { ReloadResult, ToolsError, ToolsLinks, WorkspaceToolsState } from "../../model/types";
import type { ApiResult } from "../api/workspaceToolsApi";
import { useWorkspaceToolsActions } from "../store/useWorkspaceToolsActions";
import { useWorkspaceToolsStore } from "../store/useWorkspaceToolsStore";
import { answer, toolsState } from "../testUtils/toolsState";
import { WorkspaceToolsRoot } from "../WorkspaceToolsRoot";
import { LOADING_STATUS_DELAY_MS, useWorkspaceToolsStatus } from "./useWorkspaceToolsStatus";
import { becameFailed, becameReady, stateChanging } from "./useWorkspaceToolsSync";

const mockPage = { isLogged: true, isReadOnly: false };
const TOOLS_REPOSITORY = "group/workspace-tools";
const mockWorkspace: { path: string; toolsRepository?: string } = {
	path: "workspace",
	toolsRepository: TOOLS_REPOSITORY,
};
const mockApi = {
	getState: jest.fn<Promise<ApiResult<WorkspaceToolsState>>, []>(),
	ensure: jest.fn<Promise<ApiResult<WorkspaceToolsState>>, [boolean?]>(),
	getLink: jest.fn<Promise<ApiResult<{ pathname: string } | null>>, []>(),
	reload: jest.fn<Promise<ApiResult<ReloadResult>>, [string?]>(),
};
const mockToast = jest.fn();

jest.mock("@ui-kit/Toast", () => ({
	...jest.requireActual("@ui-kit/Toast"),
	toast: (...args: unknown[]) => mockToast(...args),
}));

jest.mock("@ext/localization/locale/translate", () => {
	const actual = jest.requireActual("@ext/localization/locale/translate");
	return {
		...actual,
		// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
		__esModule: true,
		default: (key: string, values?: Record<string, string | number>) =>
			key.startsWith("workspace-tools.") ? actual.default(key, values, "en") : key,
		getCurrentLanguage: () => "en",
	};
});
const mockRefreshPage = jest.fn();

// lowlight does not render under jsdom.
jest.mock("@ext/markdown/elements/codeBlockLowlight/render/component/CodeBlock", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: ({ children }: { children?: unknown }) => <pre>{children as never}</pre>,
}));
jest.mock("@core/Api/useRouter", () => ({ useRouter: () => ({ pushPath: jest.fn() }) }));
const mockShowLandedTools = jest.fn(async (_apiUrlCreator: unknown) => undefined);
const mockShowFailedTools = jest.fn(async (_apiUrlCreator: unknown) => undefined);
const mockShowWaitingTools = jest.fn(async (_apiUrlCreator: unknown) => undefined);
const mockApiUrlCreator: { articlePath: string; catalogName?: string } = { articlePath: "catalog/article" };

jest.mock("@core-ui/utils/initGlobalFuncs", () => ({ refreshPage: () => mockRefreshPage() }));
jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => {
	const getCreator = () => {
		return mockApiUrlCreator;
	};
	return { useApiUrlCreator: getCreator, useGetApiUrlCreator: () => getCreator };
});
jest.mock("./showLandedTools", () => ({
	showLandedTools: (apiUrlCreator: unknown) => mockShowLandedTools(apiUrlCreator),
	showFailedTools: (apiUrlCreator: unknown) => mockShowFailedTools(apiUrlCreator),
	showWaitingTools: (apiUrlCreator: unknown) => mockShowWaitingTools(apiUrlCreator),
}));

const mockPlatform = { isDocportal: false, canConfigureWorkspace: false };
const mockCheckPermission = jest.fn((..._args: unknown[]) => mockPlatform.canConfigureWorkspace);

jest.mock("@core-ui/hooks/usePlatform", () => ({
	usePlatform: () => ({
		isWeb: !mockPlatform.isDocportal,
		isTauri: false,
		isDocportal: mockPlatform.isDocportal,
		isStatic: false,
		isStaticCli: false,
	}),
}));
jest.mock("@ext/security/logic/Permission/components/PermissionService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: {
		useCheckPermission: (...args: unknown[]) => mockCheckPermission(...args),
	},
}));

jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: {
		get value() {
			return { isLogged: mockPage.isLogged, conf: { basePath: "", isReadOnly: mockPage.isReadOnly } };
		},
	},
}));
jest.mock("@core-ui/ContextServices/Workspace", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { current: () => mockWorkspace },
}));
jest.mock("../api/workspaceToolsApi", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	DISABLED_STATE: { enabled: false },
	useWorkspaceToolsApi: () => mockApi,
}));

const cloneError: ToolsError = { kind: "clone", message: "Invalid source data", seq: 4 };

const StatusProbe = () => {
	const status = useWorkspaceToolsStatus();
	if (!status) return null;
	return (
		<div data-kind={status.kind} data-testid="status">
			{status.title}
			{status.text}
			{status.hint}
		</div>
	);
};

const statusOfKind = (kind: string) => {
	const status = screen.queryByTestId("status");
	return status?.getAttribute("data-kind") === kind ? status : null;
};

const Root = () => (
	<>
		<WorkspaceToolsRoot />
		<StatusProbe />
	</>
);

const renderRoot = async () => {
	let result: ReturnType<typeof render>;
	await act(async () => {
		result = render(<Root />);
	});
	return result;
};

beforeEach(() => {
	jest.clearAllMocks();
	act(() =>
		useWorkspaceToolsStore.setState({
			state: { enabled: false },
			dismissedErrorSeq: null,
			loadingCount: 0,
			workspace: null,
		}),
	);
});

describe("workspace tools while signed out", () => {
	test("tells the server quietly, without the loading indicator, and shows no error", async () => {
		mockPage.isLogged = false;
		mockApi.getState.mockResolvedValue(answer(toolsState({ onDisk: false, status: "error", error: cloneError })));
		mockApi.ensure.mockResolvedValue(answer(toolsState({ onDisk: false, status: "absent" })));
		const startLoading = jest.spyOn(useWorkspaceToolsStore.getState(), "startLoading");

		await renderRoot();

		expect(mockApi.ensure).toHaveBeenCalledTimes(1);
		expect(mockApi.ensure).toHaveBeenCalledWith(true);
		expect(startLoading).not.toHaveBeenCalled();
		expect(screen.queryByTestId("workspace-tools-error-modal")).toBeNull();
	});

	test("reads back the open page that waits for the tools once the server says they will not come", async () => {
		mockPage.isLogged = false;
		mockApi.getState.mockResolvedValue(answer(toolsState({ onDisk: false, status: "absent" })));
		mockApi.ensure.mockResolvedValue(answer(toolsState({ onDisk: false, status: "absent", noSource: true })));

		await renderRoot();

		expect(mockShowFailedTools).toHaveBeenCalledWith(mockApiUrlCreator);
		expect(screen.queryByTestId("workspace-tools-error-modal")).toBeNull();
	});

	test("keeps an error that landed while signed out from showing after signing in", async () => {
		mockPage.isLogged = false;
		mockApi.getState.mockResolvedValue(answer(toolsState({ onDisk: true, error: cloneError })));
		const { rerender } = await renderRoot();

		mockPage.isLogged = true;
		await act(async () => rerender(<Root />));

		expect(screen.queryByTestId("workspace-tools-error-modal")).toBeNull();
	});

	test("clones and shows the error once signed in", async () => {
		mockPage.isLogged = true;
		mockApi.getState.mockResolvedValue(answer(toolsState({ onDisk: false, status: "absent" })));
		mockApi.ensure.mockResolvedValue(
			answer(toolsState({ onDisk: false, status: "error", error: { ...cloneError, seq: 5 } })),
		);

		await renderRoot();

		expect(mockApi.ensure).toHaveBeenCalledTimes(1);
		expect(screen.getByTestId("workspace-tools-error-modal")).toBeTruthy();
		expect(mockShowFailedTools).toHaveBeenCalledWith(mockApiUrlCreator);
		expect(mockShowLandedTools).not.toHaveBeenCalled();
	});
});

describe("the first clone of the workspace tools", () => {
	test("shows the workspace fragments once when it lands", async () => {
		mockPage.isLogged = true;
		mockApi.getState.mockResolvedValue(answer(toolsState({ onDisk: false, status: "absent" })));
		mockApi.ensure.mockResolvedValue(answer(toolsState({ onDisk: true, status: "ready" })));

		await renderRoot();

		expect(mockApi.ensure).toHaveBeenCalledTimes(1);
		expect(mockApi.ensure).toHaveBeenCalledWith(true);
		expect(mockShowLandedTools).toHaveBeenCalledTimes(1);
		expect(mockShowLandedTools).toHaveBeenCalledWith(mockApiUrlCreator);
	});

	test("leaves the page alone when the tools were already there", async () => {
		mockPage.isLogged = true;
		mockApi.getState.mockResolvedValue(answer(toolsState({ onDisk: true, status: "ready" })));

		await renderRoot();

		expect(mockApi.ensure).not.toHaveBeenCalled();
		expect(mockShowLandedTools).not.toHaveBeenCalled();
	});

	test.each([
		["absent", true],
		["cloning", true],
		["error", true],
		["ready", false],
	] as const)("counts moving from %s to ready as the tools landing: %s", (status, landed) => {
		expect(becameReady(toolsState({ status }), toolsState({ status: "ready" }))).toBe(landed);
	});

	test.each([
		["absent", true],
		["cloning", true],
		["error", false],
		["ready", false],
	] as const)("counts moving from %s to a failure as the tools failing to land: %s", (status, failed) => {
		expect(becameFailed(toolsState({ status }), toolsState({ status: "error", error: cloneError }))).toBe(failed);
	});

	test("counts learning that no GES source will clone them as the tools failing to land, once", () => {
		const noSource = toolsState({ status: "absent", onDisk: false, noSource: true });

		expect(becameFailed(toolsState({ status: "absent", onDisk: false }), noSource)).toBe(true);
		expect(becameFailed(noSource, noSource)).toBe(false);
		expect(becameReady(noSource, toolsState({ status: "ready" }))).toBe(true);
	});

	test("does not count a first answer after a workspace switch as the tools landing", () => {
		expect(becameReady({ enabled: false }, toolsState({ status: "ready" }))).toBe(false);
	});
});

describe("what refreshes the tools state", () => {
	test.each([
		"article/updateContent",
		"article/create",
		"article/move",
		"item/remove",
		"item/updateProps",
		"catalog/updateNavigation",
		"article/resource/set",
		"versionControl/mergeConflict/resolve",
		"versionControl/discard",
		"storage/publish",
		"storage/fetch",
		"storage/getAllSyncCount",
		"fs/handleEvents",
	])("includes %s, which can change what is unpublished", (command) => {
		expect(stateChanging().has(command)).toBe(true);
	});
});

describe("a way into the tools after a failed load", () => {
	const failed = (links: Partial<ToolsLinks> = {}) =>
		toolsState({
			status: "error",
			error: cloneError,
			links: { catalog: null, fragments: null, templates: null, ...links },
		});

	test("offers to go to the catalog only when there is a link to it", async () => {
		mockPage.isLogged = true;
		mockApi.getState.mockResolvedValue(answer(failed()));
		await renderRoot();

		expect(screen.getByTestId("workspace-tools-error-modal")).toBeTruthy();
		expect(screen.queryByTestId("workspace-tools-error-goto")).toBeNull();
	});

	test("offers to go to the catalog when it is linked", async () => {
		mockPage.isLogged = true;
		mockApi.getState.mockResolvedValue(answer(failed({ catalog: "/workspace-tools" })));
		await renderRoot();

		expect(screen.getByTestId("workspace-tools-error-goto")).toBeTruthy();
	});

	test("shows the dismissed error again when it leads nowhere", async () => {
		act(() => {
			useWorkspaceToolsStore.getState().setState(null, failed());
			useWorkspaceToolsStore.getState().dismissError(cloneError.seq);
		});
		mockApi.ensure.mockResolvedValue(answer(failed()));
		mockApi.getLink.mockResolvedValue(answer(null));
		const { result } = renderHook(() => useWorkspaceToolsActions());

		await act(() => result.current.openLink("catalog"));
		expect(useWorkspaceToolsStore.getState().dismissedErrorSeq).toBeNull();

		act(() => useWorkspaceToolsStore.getState().dismissError(cloneError.seq));
		await act(() => result.current.openTool("fragment", "x"));
		expect(useWorkspaceToolsStore.getState().dismissedErrorSeq).toBeNull();
	});
});

describe("workspace tools status on DocPortal", () => {
	beforeEach(() => {
		Object.assign(mockPlatform, { isDocportal: true, canConfigureWorkspace: true });
		mockApi.getState.mockResolvedValue(answer(toolsState({ onDisk: true })));
	});

	afterEach(() => {
		Object.assign(mockPlatform, { isDocportal: false, canConfigureWorkspace: false });
		mockPage.isLogged = true;
		mockWorkspace.toolsRepository = TOOLS_REPOSITORY;
		jest.useRealTimers();
	});

	test.each([
		["before sign-in", false, TOOLS_REPOSITORY, true],
		["without a configured repository", true, undefined, true],
		["for a signed-in user who cannot configure the workspace", true, TOOLS_REPOSITORY, false],
	] as const)("skips the status request %s", async (_, isLogged, toolsRepository, canConfigureWorkspace) => {
		mockPage.isLogged = isLogged;
		mockWorkspace.toolsRepository = toolsRepository;
		mockPlatform.canConfigureWorkspace = canConfigureWorkspace;
		const { rerender } = await renderRoot();

		expect(mockApi.getState).not.toHaveBeenCalled();
		expect(mockCheckPermission).toHaveBeenCalledWith(configureWorkspacePermission, mockWorkspace.path);

		mockPage.isLogged = true;
		mockWorkspace.toolsRepository = TOOLS_REPOSITORY;
		mockPlatform.canConfigureWorkspace = true;
		await act(async () => rerender(<Root />));

		expect(mockApi.getState).toHaveBeenCalledTimes(1);
		expect(mockApi.ensure).not.toHaveBeenCalled();
	});

	test("cancels a pending status refresh on sign-out", async () => {
		jest.useFakeTimers();
		mockPage.isLogged = true;
		const { rerender } = await renderRoot();
		expect(mockApi.getState).toHaveBeenCalledTimes(1);

		await act(async () => emitApiEvent("on-did-command", { command: "storage/fetch", args: {}, result: null }));
		mockPage.isLogged = false;
		await act(async () => rerender(<Root />));
		await act(async () => jest.runOnlyPendingTimers());

		expect(mockApi.getState).toHaveBeenCalledTimes(1);
	});
});

describe("a failed load on DocPortal", () => {
	afterEach(() => Object.assign(mockPlatform, { isDocportal: false, canConfigureWorkspace: false }));

	const failedOnServer = () => answer(toolsState({ status: "error", error: cloneError }));

	test("neither fetches state nor shows errors or warnings to a signed-in non-admin", async () => {
		Object.assign(mockPlatform, { isDocportal: true, canConfigureWorkspace: false });
		mockPage.isLogged = true;
		mockApi.getState.mockResolvedValue(failedOnServer());
		await renderRoot();

		expect(mockApi.getState).not.toHaveBeenCalled();
		expect(screen.queryByTestId("workspace-tools-error-modal")).toBeNull();
		expect(statusOfKind("warning")).toBeNull();

		act(() =>
			useWorkspaceToolsStore.getState().setState(
				null,
				toolsState({
					onDisk: true,
					error: { kind: "fetch", code: "no-access", message: "Unauthorized", seq: 6 },
				}),
			),
		);
		expect(screen.queryByTestId("workspace-tools-error-modal")).toBeNull();
		expect(statusOfKind("warning")).toBeNull();
	});

	test("shows the error with Reload to a workspace administrator", async () => {
		Object.assign(mockPlatform, { isDocportal: true, canConfigureWorkspace: true });
		mockPage.isLogged = true;
		mockApi.getState.mockResolvedValue(failedOnServer());
		await renderRoot();

		expect(screen.getByTestId("workspace-tools-error-modal")).toBeTruthy();
		expect(screen.getByTestId("workspace-tools-error-reload")).toBeTruthy();
	});

	test("offers a workspace administrator no way into the tools catalog, which DocPortal does not show", async () => {
		Object.assign(mockPlatform, { isDocportal: true, canConfigureWorkspace: true });
		mockPage.isLogged = true;
		mockApi.getState.mockResolvedValue(failedOnServer());
		await renderRoot();

		expect(screen.getByRole("button", { name: "Reload" })).toBeTruthy();
		expect(screen.queryByRole("button", { name: "Open shared materials" })).toBeNull();
	});
});

describe("a failed load on a page of a catalog the user only reads", () => {
	afterEach(() => {
		mockPage.isReadOnly = false;
	});

	test("still offers Reload on the web, where the command lets anyone reload their own copy", async () => {
		mockPage.isLogged = true;
		mockPage.isReadOnly = true;
		mockApi.getState.mockResolvedValue(answer(toolsState({ status: "error", error: cloneError })));
		await renderRoot();

		expect(screen.getByRole("button", { name: "Reload" })).toBeTruthy();
	});
});

describe("an error from lack of access to the tools repository", () => {
	/** The outline look of a secondary button; a primary one is filled instead. */
	const isSecondary = (button: HTMLElement) => button.className.includes("bg-secondary-bg");

	const showError = async (error: ToolsError) => {
		mockPage.isLogged = true;
		mockApi.getState.mockResolvedValue(answer(toolsState({ status: "error", onDisk: true, error })));
		await renderRoot();
		return {
			reload: screen.getByTestId("workspace-tools-error-reload"),
			close: screen.getByRole("button", { name: "Close" }),
		};
	};

	/** Buttons of the footer in their order on screen. */
	const footerOrder = (reload: HTMLElement, close: HTMLElement) =>
		Array.from(reload.parentElement?.querySelectorAll("button") ?? []).map((button) =>
			button === reload ? "reload" : button === close ? "close" : button.dataset.testid,
		);

	test("still offers Reload, as a secondary action before a primary Close", async () => {
		const { reload, close } = await showError({ ...cloneError, code: "no-access" });

		expect(isSecondary(reload)).toBe(true);
		expect(isSecondary(close)).toBe(false);
		expect(footerOrder(reload, close)).toEqual(["workspace-tools-error-goto", "reload", "close"]);
	});

	test("while any other failed load makes Reload the primary action, last", async () => {
		const { reload, close } = await showError(cloneError);

		expect(isSecondary(reload)).toBe(false);
		expect(isSecondary(close)).toBe(true);
		expect(footerOrder(reload, close)).toEqual(["close", "workspace-tools-error-goto", "reload"]);
	});
});

describe("an unexpected failure of the load", () => {
	const RAW = "cannot read catalog: nothing at '.workspace/tools'";
	const MESSAGE = "An unexpected error occurred. If it persists, contact the workspace administrator.";

	const showError = async (error: ToolsError) => {
		mockPage.isLogged = true;
		mockApi.getState.mockResolvedValue(answer(toolsState({ status: "error", onDisk: true, error })));
		await renderRoot();
	};

	test("shows its own text only in the technical details, never as the message", async () => {
		await showError({ ...cloneError, message: MESSAGE, details: RAW });

		const dialog = screen.getByRole("alertdialog");
		expect(within(dialog).getByText(MESSAGE)).toBeTruthy();
		const details = screen.getByTestId("workspace-tools-error-details");
		expect(details.textContent).toContain("technical-details");
		expect(details.textContent).toContain(RAW);
		expect(dialog.textContent.replace(details.textContent, "")).not.toContain(RAW);
	});

	test("leaves a known failure without technical details", async () => {
		await showError({ ...cloneError, code: "no-access" });

		expect(screen.getByTestId("workspace-tools-error-modal")).toBeTruthy();
		expect(screen.queryByTestId("workspace-tools-error-details")).toBeNull();
	});
});

describe("a failed update of the tools already on disk", () => {
	const TITLE = "Could not update the shared materials";
	const LAST_SHOWN = "The last downloaded versions are shown.";
	const NETWORK_ACTION = "Check your internet connection. The update is retried the next time the page loads.";
	const updateFailed = (seq: number, code?: ToolsError["code"]): ToolsError => ({
		kind: "fetch",
		message: "Failed to fetch",
		seq,
		...(code ? { code } : {}),
	});
	const showState = (state: WorkspaceToolsState) =>
		act(() => useWorkspaceToolsStore.getState().setState("workspace", state));

	const indicator = () => statusOfKind("warning");
	const openDetails = () => screen.getByTestId("status").textContent;

	test("is told by an icon whose popover names the reason and what to do, and never raises the dialog", async () => {
		mockPage.isLogged = true;
		mockApi.getState.mockResolvedValue(answer(toolsState({ onDisk: true, error: updateFailed(7, "network") })));
		await renderRoot();

		expect(screen.queryByTestId("workspace-tools-error-modal")).toBeNull();
		expect(openDetails()).toBe(`${TITLE}The server is unreachable. ${LAST_SHOWN}${NETWORK_ACTION}`);
		expect(mockToast).not.toHaveBeenCalled();
	});

	test("follows the current error: another reason replaces the first, a successful update clears it", async () => {
		mockPage.isLogged = true;
		mockApi.getState.mockResolvedValue(answer(toolsState({ onDisk: true, error: updateFailed(7, "network") })));
		await renderRoot();

		showState(toolsState({ onDisk: true, error: updateFailed(8, "no-access") }));
		expect(openDetails()).toContain("No access to the repository.");

		showState(toolsState({ onDisk: true }));
		expect(indicator()).toBeNull();
	});

	test.each([
		["the server could not be reached", "network", `The server is unreachable. ${LAST_SHOWN}${NETWORK_ACTION}`],
		[
			"the repository refused the user",
			"no-access",
			`No access to the repository. ${LAST_SHOWN}Ask the workspace administrator to give you access to the shared materials repository.`,
		],
		[
			"anything else failed",
			undefined,
			`The update failed. ${LAST_SHOWN}The update is retried the next time the page loads. If the error stays, tell the workspace administrator.`,
		],
	] as const)("names the reason and the action when %s, never in the dialog", async (_, code, details) => {
		mockPage.isLogged = true;
		mockApi.getState.mockResolvedValue(answer(toolsState({ onDisk: true, error: updateFailed(9, code) })));
		await renderRoot();

		expect(screen.queryByTestId("workspace-tools-error-modal")).toBeNull();
		expect(openDetails()).toBe(`${TITLE}${details}`);
	});

	test("leaves a failed clone to the dialog", async () => {
		mockPage.isLogged = true;
		mockApi.getState.mockResolvedValue(answer(toolsState({ status: "error", onDisk: false, error: cloneError })));
		await renderRoot();

		expect(screen.getByTestId("workspace-tools-error-modal")).toBeTruthy();
		expect(indicator()).toBeNull();
	});

	describe("on DocPortal", () => {
		beforeEach(() => Object.assign(mockPlatform, { isDocportal: true, canConfigureWorkspace: true }));
		afterEach(() => Object.assign(mockPlatform, { isDocportal: false, canConfigureWorkspace: false }));

		test("names the server token and env vars on no-access without blaming the workspace administrator", async () => {
			mockPage.isLogged = true;
			mockApi.getState.mockResolvedValue(
				answer(toolsState({ onDisk: true, error: updateFailed(10, "no-access") })),
			);
			await renderRoot();

			expect(screen.queryByTestId("workspace-tools-error-modal")).toBeNull();
			const details = openDetails();
			expect(details).toContain("The server token has no access to the repository.");
			expect(details).toContain("WEBHOOK_TOKEN");
			expect(details).toContain("AUTO_PULL_TOKEN");
			expect(details).not.toContain("workspace administrator");
		});

		test("points to DocPortal server logs on other failures without blaming the workspace administrator", async () => {
			mockPage.isLogged = true;
			mockApi.getState.mockResolvedValue(answer(toolsState({ onDisk: true, error: updateFailed(11) })));
			await renderRoot();

			expect(screen.queryByTestId("workspace-tools-error-modal")).toBeNull();
			const details = openDetails();
			expect(details).toContain("Check the DocPortal server logs and retry the update later.");
			expect(details).not.toContain("workspace administrator");
		});
	});
});

describe("a reload the server refuses before it deletes anything", () => {
	const NETWORK_REFUSAL =
		"The server is unreachable, so the shared materials were not reloaded. Unpublished changes are kept. Check the connection and try again.";
	const refusal = (seq: number, code?: ToolsError["code"], message = "Git text of the failure"): ToolsError => ({
		kind: "reload",
		message,
		seq,
		...(code ? { code } : {}),
	});
	const updateFailed: ToolsError = { kind: "fetch", message: "Failed to fetch", seq: 10, code: "network" };
	const refused = (answerRefusal: ToolsError) =>
		answer<ReloadResult>({ kind: "done", state: toolsState({ onDisk: true }), refusal: answerRefusal });
	const showState = (state: WorkspaceToolsState) =>
		act(() => useWorkspaceToolsStore.getState().setState("workspace", state));
	const dialog = () => screen.queryByTestId("workspace-tools-error-modal");
	const closeDialog = () => act(async () => fireEvent.click(screen.getByRole("button", { name: "Close" })));

	const renderReady = async (state = toolsState({ onDisk: true })) => {
		mockPage.isLogged = true;
		mockApi.getState.mockResolvedValue(answer(state));
		await renderRoot();
		const { result } = renderHook(() => useWorkspaceToolsActions());
		return async (answerRefusal: ToolsError) => {
			mockApi.reload.mockResolvedValueOnce(refused(answerRefusal));
			await act(() => result.current.reload());
		};
	};

	test("says why every time it is asked for, even after a failed update was told", async () => {
		const reloadRefused = await renderReady(toolsState({ onDisk: true, error: updateFailed }));

		for (const seq of [11, 12]) {
			await reloadRefused(refusal(seq, "network"));

			expect(dialog().textContent).toContain(NETWORK_REFUSAL);
			await closeDialog();
			expect(dialog()).toBeNull();
		}
		expect(mockToast).not.toHaveBeenCalled();
		expect(mockRefreshPage).not.toHaveBeenCalled();
	});

	test("stays in the dialog until it is closed, whatever fails after it", async () => {
		const reloadRefused = await renderReady();

		await reloadRefused(refusal(11, "network"));
		showState(toolsState({ onDisk: true, error: { ...updateFailed, seq: 12 } }));

		expect(dialog().textContent).toContain(NETWORK_REFUSAL);
		await closeDialog();
		expect(dialog()).toBeNull();

		await reloadRefused(refusal(13, "network"));
		expect(dialog().textContent).toContain(NETWORK_REFUSAL);
	});

	test("has a title of its own, and keeps the words of any reason but the network", async () => {
		const reloadRefused = await renderReady();

		await reloadRefused(refusal(11, undefined, "Storage not connected"));

		expect(screen.getByRole("alertdialog", { name: "Could not reload the shared materials" })).toBeTruthy();
		expect(dialog().textContent).toContain("Storage not connected");
	});

	test("belongs to the workspace it was asked in: a switch away and back does not bring it back", async () => {
		const reloadRefused = await renderReady();
		await reloadRefused(refusal(11, "network"));

		act(() => useWorkspaceToolsStore.getState().switchWorkspace("another"));
		act(() => useWorkspaceToolsStore.getState().switchWorkspace("workspace"));
		showState(toolsState({ onDisk: true }));

		expect(dialog()).toBeNull();
	});
});

describe("the way into the tools from the error dialog", () => {
	afterEach(() => {
		mockApiUrlCreator.catalogName = undefined;
	});

	test("is not offered inside the tools catalog, where the user already is", async () => {
		mockPage.isLogged = true;
		mockApiUrlCreator.catalogName = "workspace-tools";
		mockApi.getState.mockResolvedValue(answer(toolsState({ status: "error", error: cloneError })));
		await renderRoot();

		expect(screen.getByTestId("workspace-tools-error-modal")).toBeTruthy();
		expect(screen.queryByTestId("workspace-tools-error-goto")).toBeNull();
	});
});

describe("a reload while its request runs", () => {
	const refused = answer<ReloadResult>({
		kind: "done",
		state: toolsState({ onDisk: true }),
		refusal: { kind: "reload", message: "Git text", seq: 21, code: "network" },
	});
	const startReload = async () => {
		mockPage.isLogged = true;
		mockApi.getState.mockResolvedValue(answer(toolsState({ onDisk: true })));
		await renderRoot();
		const { result } = renderHook(() => useWorkspaceToolsActions());
		let respond: (value: ApiResult<ReloadResult>) => void;
		mockApi.reload.mockReturnValueOnce(new Promise((resolve) => (respond = resolve)));
		let pending: Promise<void>;
		await act(async () => {
			pending = result.current.reload("0");
		});
		return async (value: ApiResult<ReloadResult>) => {
			await act(async () => {
				respond(value);
				await pending;
			});
		};
	};

	test("shows at once that it checks the connection, not that the tools load, in place of the update-failed icon", async () => {
		mockPage.isLogged = true;
		mockApi.getState.mockResolvedValue(
			answer(toolsState({ onDisk: true, error: { kind: "fetch", message: "offline", seq: 20 } })),
		);
		await renderRoot();
		expect(statusOfKind("warning")).toBeTruthy();
		const { result } = renderHook(() => useWorkspaceToolsActions());
		let respond: (value: ApiResult<ReloadResult>) => void;
		mockApi.reload.mockReturnValueOnce(new Promise((resolve) => (respond = resolve)));
		let pending: Promise<void>;
		await act(async () => {
			pending = result.current.reload("0");
		});

		expect(statusOfKind("loading").textContent).toBe("Reloading the shared materials…");
		expect(statusOfKind("warning")).toBeNull();
		await act(async () => {
			respond(refused);
			await pending;
		});
	});

	test("shows the tools to the fragments that waited for them, once it deleted nothing", async () => {
		const respond = await startReload();

		await respond(refused);

		expect(mockShowWaitingTools).toHaveBeenCalledWith(mockApiUrlCreator);
		expect(mockRefreshPage).not.toHaveBeenCalled();
	});
});

describe("the loading indicator", () => {
	const loading = () => statusOfKind("loading");

	afterEach(() => jest.useRealTimers());

	test("stays down for a load that ends within the delay, so a workspace switch does not blink", async () => {
		jest.useFakeTimers();
		await renderRoot();
		act(() => useWorkspaceToolsStore.getState().switchWorkspace("workspace"));
		act(() => useWorkspaceToolsStore.getState().setState("workspace", toolsState({ onDisk: true })));

		let stopLoading: () => void;
		act(() => {
			stopLoading = useWorkspaceToolsStore.getState().startLoading();
		});
		act(() => jest.advanceTimersByTime(LOADING_STATUS_DELAY_MS - 1));
		expect(loading()).toBeNull();

		act(() => stopLoading());
		act(() => jest.advanceTimersByTime(LOADING_STATUS_DELAY_MS));
		expect(loading()).toBeNull();
	});

	test("appears once a load outlasts the delay, and goes with the load", async () => {
		jest.useFakeTimers();
		await renderRoot();
		act(() => useWorkspaceToolsStore.getState().switchWorkspace("workspace"));
		act(() => useWorkspaceToolsStore.getState().setState("workspace", toolsState({ onDisk: true })));

		let stopLoading: () => void;
		act(() => {
			stopLoading = useWorkspaceToolsStore.getState().startLoading();
		});
		act(() => jest.advanceTimersByTime(LOADING_STATUS_DELAY_MS));
		expect(loading().textContent).toBe("Loading shared materials");

		act(() => stopLoading());
		expect(loading()).toBeNull();
	});
});
