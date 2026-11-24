import type PageDataContext from "@core/Context/PageDataContext";
import catalogSubject from "@core/Operations/catalogSubject";
import type { OperationEvent, OperationState } from "@core/Operations/Operation";
import FetchService from "@core-ui/ApiServices/FetchService";
import { PageDataContextContext } from "@core-ui/ContextServices/PageDataContext";
import type { PublishProgress } from "@ext/git/core/GitPublish/logic/PublishProgress";
import UiLanguage from "@ext/localization/core/model/Language";
import { cachedSettingsStore, getCachedSetting } from "@ext/settings/logic/cachedSettingsStore";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import usePublishProgress from "./usePublishProgress";

jest.mock("@core-ui/ApiServices/FetchService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { fetch: jest.fn() },
}));
jest.mock("@core-ui/ContextServices/Workspace", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { current: () => ({ path: "/workspace" }) },
}));

type ReadResult = { done: false; value: Uint8Array } | { done: true; value: undefined };
type PushPhase = Extract<PublishProgress, { type: "push" }>["data"]["phase"];

const fetchMock = FetchService.fetch as jest.Mock;

const openConnection = (signal: AbortSignal) => {
	const results: ReadResult[] = [];
	let wake: (() => void) | null = null;
	const push = (result: ReadResult) => {
		results.push(result);
		wake?.();
	};
	const read = async (): Promise<ReadResult> => {
		while (results.length === 0) {
			await new Promise<void>((resolve) => {
				wake = resolve;
			});
		}
		return results.shift();
	};
	signal.addEventListener("abort", () => push({ done: true, value: undefined }));

	return {
		response: { ok: true, body: { getReader: () => ({ read, cancel: async () => undefined }) } },
		send: (event: OperationEvent) =>
			push({ done: false, value: new TextEncoder().encode(`${JSON.stringify(event)}\n`) }),
	};
};

const pushEvent = (id: number, phase: PushPhase, objectsHandled = 0, totalObjects = 0): PublishProgress => ({
	type: "push",
	data: { id, phase, objectsHandled, totalObjects, bytes: 0, uploadSpeedBytes: 0, sentBytes: 512, totalBytes: 2048 },
});

const publishOf = (catalogName: string, patch: Partial<OperationState> = {}): OperationState => ({
	id: `op-${catalogName}`,
	kind: "publish",
	subject: catalogSubject("/workspace", catalogName),
	status: "running",
	progress: null,
	seq: 0,
	cancellable: false,
	error: null,
	...patch,
});

const wrapper = ({ children }: { children: ReactNode }) => (
	<PageDataContextContext.Provider value={{ conf: { basePath: "/publish-progress" } } as PageDataContext}>
		{children}
	</PageDataContextContext.Provider>
);

describe("usePublishProgress", () => {
	const originalLanguage = getCachedSetting("general.language");
	let connections: ReturnType<typeof openConnection>[];

	const receive = async (event: OperationEvent) => {
		await act(async () => {
			connections[connections.length - 1].send(event);
			for (let turn = 0; turn < 20; turn++) await Promise.resolve();
		});
	};

	const update = (operation: OperationState) => receive({ type: "update", operation });

	const mountHook = async () => {
		const hook = renderHook(() => usePublishProgress("docs"), { wrapper });
		await act(async () => {
			for (let turn = 0; turn < 20; turn++) await Promise.resolve();
		});
		return hook;
	};

	beforeEach(() => {
		cachedSettingsStore.getState().set("general.language", UiLanguage.ru);
		connections = [];
		fetchMock.mockReset();
		fetchMock.mockImplementation(async (...args: unknown[]) => {
			const connection = openConnection(args[6] as AbortSignal);
			connections.push(connection);
			return connection.response;
		});
	});

	afterEach(() => cachedSettingsStore.getState().set("general.language", originalLanguage));

	it("has nothing to show while no publish of the catalog is going", async () => {
		const { result, unmount } = await mountHook();
		await receive({ type: "snapshot", operations: [] });

		expect(result.current).toEqual({
			isRunning: false,
			progress: null,
			operationId: null,
			status: null,
			cancellable: false,
		});
		unmount();
	});

	it("is a publish without a stage until the push reports one", async () => {
		const { result, unmount } = await mountHook();

		await update(publishOf("docs", { cancellable: true }));

		expect(result.current).toMatchObject({
			isRunning: true,
			progress: null,
			operationId: "op-docs",
			status: "running",
			cancellable: true,
		});
		unmount();
	});

	it("describes the stage the push is at", async () => {
		const { result, unmount } = await mountHook();

		await update(publishOf("docs", { seq: 1, progress: pushEvent(7, "buildingPack", 120, 340) }));

		expect(result.current).toEqual({
			isRunning: true,
			operationId: "op-docs",
			status: "running",
			cancellable: false,
			progress: {
				stage: "Подготовка изменений",
				overallPercent: 7,
				sentBytes: 512,
				totalBytes: 2048,
				speed: "",
				transferred: "512 Б",
				total: "2 КБ",
				eta: "",
				details: "Подготовлено 120 объектов из 340",
			},
		});
		unmount();
	});

	it("starts the second attempt of a publish from its first stage, not from where the first one stopped", async () => {
		const { result, unmount } = await mountHook();
		const first = (patch: Partial<OperationState>) => publishOf("docs", { id: "attempt-1", ...patch });
		const second = (patch: Partial<OperationState>) => publishOf("docs", { id: "attempt-2", ...patch });

		await update(first({ seq: 1, progress: pushEvent(7, "uploading", 340, 340) }));
		expect(result.current.progress).toMatchObject({ stage: "Передача изменений" });

		await update(first({ seq: 2, status: "error", progress: pushEvent(7, "uploading", 340, 340) }));
		expect(result.current).toMatchObject({
			isRunning: false,
			progress: null,
			operationId: "attempt-1",
			status: "error",
		});

		await receive({ type: "snapshot", operations: [] });
		await update(second({ seq: 0 }));
		expect(result.current).toMatchObject({
			isRunning: true,
			progress: null,
			operationId: "attempt-2",
			status: "running",
		});

		await update(second({ seq: 1, progress: pushEvent(8, "negotiating", 0, 1) }));
		expect(result.current.progress).toEqual({
			stage: "Согласование с хранилищем",
			overallPercent: 5,
			sentBytes: 512,
			totalBytes: 2048,
			speed: "",
			transferred: "512 Б",
			total: "2 КБ",
			eta: "",
			details: "",
		});
		unmount();
	});

	it("does not react to a publish of another catalog", async () => {
		const { result, unmount } = await mountHook();
		await update(publishOf("docs", { seq: 1, progress: pushEvent(7, "buildingPack", 120, 340) }));
		const before = result.current;

		await update(publishOf("other", { seq: 1, progress: pushEvent(9, "uploading", 10, 20) }));
		await update(publishOf("other", { seq: 2, status: "done" }));

		expect(result.current).toEqual(before);
		unmount();
	});

	it("shows nothing for a publish that goes in another catalog only", async () => {
		const { result, unmount } = await mountHook();

		await update(publishOf("other", { seq: 1, progress: pushEvent(9, "uploading", 10, 20) }));

		expect(result.current).toEqual({
			isRunning: false,
			progress: null,
			operationId: null,
			status: null,
			cancellable: false,
		});
		unmount();
	});

	it("shows nothing once the publish is over, whatever it ended with", async () => {
		const { result, unmount } = await mountHook();
		await update(publishOf("docs", { seq: 1, progress: pushEvent(7, "uploading", 80, 340) }));

		await update(publishOf("docs", { seq: 2, status: "done", progress: pushEvent(7, "uploading", 80, 340) }));

		expect(result.current).toMatchObject({
			isRunning: false,
			progress: null,
			operationId: "op-docs",
			status: "done",
		});
		unmount();
	});

	it("keeps the settlement after the registry removes the completed operation", async () => {
		const { result, unmount } = await mountHook();
		await update(publishOf("docs", { seq: 1, progress: pushEvent(7, "uploading", 80, 340) }));
		await update(
			publishOf("docs", {
				seq: 2,
				status: "cancelled",
				cancellable: false,
				progress: pushEvent(7, "uploading", 80, 340),
			}),
		);

		await receive({ type: "snapshot", operations: [] });

		expect(result.current).toMatchObject({
			isRunning: false,
			progress: null,
			operationId: "op-docs",
			status: "cancelled",
			cancellable: false,
		});
		unmount();
	});
});
