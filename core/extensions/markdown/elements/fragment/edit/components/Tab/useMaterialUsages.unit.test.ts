import type { NDJsonReadStream } from "@core/utils/readNDJson";
import ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import ErrorConfirmService from "@ext/errorHandlers/client/ErrorConfirmService";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import serializeError from "@ext/errorHandlers/logic/serializeError";
import ErrorCode from "@ext/errorHandlers/model/ErrorCode";
import { ContentLanguage } from "@ext/localization/core/model/Language";
import type {
	MaterialReference,
	MaterialUsageEvent,
	MaterialUsageItem,
	MaterialUsageRequest,
} from "@ext/serach/Searcher";
import { act, renderHook, waitFor } from "@testing-library/react";
import { useMaterialUsages } from "./useMaterialUsages";

const mockFetcher = jest.fn();
const mockApi = new ApiUrlCreator("", "docs");

jest.mock("@app/resolveModule/frontend", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default:
		() =>
		(...args: unknown[]) =>
			mockFetcher(...args),
}));
jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => ({
	useApiUrlCreator: () => mockApi,
}));
jest.mock("@ext/errorHandlers/client/ErrorConfirmService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: { notify: jest.fn() },
}));

const request: MaterialUsageRequest = {
	material: { kind: "fragment", owner: "tools", path: "tools/fragments/shared.md" },
	selectionReference: { kind: "fragment", id: "shared", lookedUpIn: "docs", scope: "workspace" },
	coverage: { type: "workspace" },
	workspacePath: "/ws",
};

const portion = (
	name = "docs",
	current = request,
	occurrence: MaterialReference = current.selectionReference,
): Extract<MaterialUsageEvent, { type: "catalog" }> => {
	const catalog = { name, title: "Одинаковый заголовок" };
	const article = { path: `${name}/a.md`, pathname: `/${name}/a`, title: "Статья", language: "none" as const };
	const item: MaterialUsageItem = {
		catalog,
		article,
		target: {
			material: current.material,
			selectionReference: current.selectionReference,
			consumer: { catalogName: name, articlePath: article.path, language: article.language },
			chain: [{ material: current.material, reference: occurrence }],
		},
	};
	return { type: "catalog", catalog, items: [item] };
};

const stream = () => {
	type Chunk = { value?: Uint8Array; done: boolean };
	const chunks: Chunk[] = [];
	let waiting: (chunk: Chunk) => void;
	const emit = (chunk: Chunk) => {
		if (!waiting) return void chunks.push(chunk);
		const resolve = waiting;
		waiting = undefined;
		resolve(chunk);
	};
	const reader = {
		read: jest.fn(() =>
			chunks.length
				? Promise.resolve(chunks.shift())
				: new Promise<Chunk>((resolve) => {
						waiting = resolve;
					}),
		),
		cancel: jest.fn(async () => emit({ done: true })),
		releaseLock: jest.fn(),
	} as unknown as NDJsonReadStream;
	return {
		reader,
		response: { ok: true, body: { getReader: () => reader } },
		push: (event: unknown) => emit({ value: new TextEncoder().encode(`${JSON.stringify(event)}\n`), done: false }),
		raw: (text: string) => emit({ value: new TextEncoder().encode(text), done: false }),
		close: () => emit({ done: true }),
	};
};

describe("Finite material usage requests", () => {
	beforeEach(() => {
		jest.clearAllMocks();
		mockFetcher.mockReset();
	});

	test("shows progressive rows until its own terminal and releases the reader", async () => {
		const first = stream();
		mockFetcher.mockResolvedValue(first.response);
		const { result } = renderHook(() => useMaterialUsages(true, request));
		await act(async () => first.push(portion()));
		expect(result.current.status).toBe("loading");
		expect(result.current.groups[0].items[0].article.title).toBe("Статья");
		await act(async () => first.push({ type: "catalog", catalog: { name: "empty", title: "Empty" }, items: [] }));
		expect(result.current.status).toBe("loading");
		await act(async () => first.push({ type: "complete", failedCatalogs: [] }));
		expect(result.current.status).toBe("complete");
		expect(first.reader.cancel).toHaveBeenCalled();
		expect(first.reader.releaseLock).toHaveBeenCalledTimes(1);
		expect(mockFetcher).toHaveBeenCalledTimes(1);
	});

	test("preserves successful rows and uses the standard stream error notification", async () => {
		const first = stream();
		mockFetcher.mockResolvedValue(first.response);
		const { result } = renderHook(() => useMaterialUsages(true, request));
		await act(async () => first.push(portion()));
		const error = serializeError(new DefaultError("Expected translated error"));
		await act(async () =>
			first.push({
				type: "partial",
				failedCatalogs: [{ name: "cold", title: "Cold", pathname: "/gitlab.example/team/cold/next/-/" }],
				error,
			}),
		);
		expect(result.current.status).toBe("partial");
		expect(result.current.groups[0].items).toHaveLength(1);
		expect(result.current.failedCatalogs.map((catalog) => catalog.name)).toEqual(["cold"]);
		expect(ErrorConfirmService.notify).toHaveBeenCalledWith(error);
	});

	test("lets FetchService notify an HTTP failure once and ends loading", async () => {
		const error = serializeError(new DefaultError("HTTP error"));
		mockFetcher.mockResolvedValue({ ok: false, status: 503, json: async () => error });
		const { result } = renderHook(() => useMaterialUsages(true, request));
		await waitFor(() => expect(result.current.status).toBe("partial"));
		expect(ErrorConfirmService.notify).toHaveBeenCalledTimes(1);
		expect(ErrorConfirmService.notify).toHaveBeenCalledWith(error);
	});

	test("retains a catalog diagnostic and its affected articles", async () => {
		const first = stream();
		mockFetcher.mockResolvedValue(first.response);
		const { result } = renderHook(() => useMaterialUsages(true, request));
		const diagnostic = {
			reason: "content-unavailable",
			articles: [{ title: "Статья с ошибкой", pathname: "/docs/broken" }],
		};
		await act(async () =>
			first.push({
				type: "partial",
				failedCatalogs: [{ name: "docs", title: "Docs", pathname: "/docs", diagnostic }],
			}),
		);
		expect(result.current.failedCatalogs[0].diagnostic).toEqual(diagnostic);
		expect(ErrorConfirmService.notify).not.toHaveBeenCalled();
	});

	test.each([
		null,
		{},
		{ reason: "unknown" },
		{ reason: "changed", articles: null },
		{
			reason: "content-unavailable",
			articles: [{ title: "Missing route" }],
		},
	])("rejects malformed catalog diagnostic %p", async (diagnostic) => {
		const first = stream();
		mockFetcher.mockResolvedValue(first.response);
		const { result } = renderHook(() => useMaterialUsages(true, request));
		await act(async () => first.push(portion()));
		await act(async () =>
			first.push({
				type: "partial",
				failedCatalogs: [{ name: "docs", title: "Docs", pathname: "/docs", diagnostic }],
			}),
		);
		expect(result.current.groups[0].items).toHaveLength(1);
		expect(result.current.failedCatalogs).toEqual([]);
		expect(ErrorConfirmService.notify).toHaveBeenCalledTimes(1);
	});

	test.each([undefined, null, 42, {}])(
		"rejects failed catalog pathname %p at the response boundary",
		async (pathname) => {
			const first = stream();
			mockFetcher.mockResolvedValue(first.response);
			const { result } = renderHook(() => useMaterialUsages(true, request));
			await act(async () => first.push(portion()));
			await act(async () =>
				first.push({
					type: "partial",
					failedCatalogs: [{ name: "cold", title: "Cold", pathname }],
				}),
			);
			expect(result.current.status).toBe("partial");
			expect(result.current.groups[0].items).toHaveLength(1);
			expect(result.current.failedCatalogs).toEqual([]);
			expect(ErrorConfirmService.notify).toHaveBeenCalledTimes(1);
			expect(first.reader.releaseLock).toHaveBeenCalledTimes(1);
		},
	);

	test("aborts closing and isolates a rapid reopen from a delayed previous response", async () => {
		const first = stream();
		const second = stream();
		let resolveFirst: (response: typeof first.response) => void;
		mockFetcher.mockImplementationOnce(
			() =>
				new Promise((resolve) => {
					resolveFirst = resolve;
				}),
		);
		mockFetcher.mockResolvedValueOnce(second.response);
		const { result, rerender } = renderHook(({ open }) => useMaterialUsages(open, request), {
			initialProps: { open: true },
		});
		const firstSignal = mockFetcher.mock.calls[0].at(-1) as AbortSignal;
		rerender({ open: false });
		expect(firstSignal.aborted).toBe(true);
		rerender({ open: true });
		await act(async () => second.push(portion("new")));
		await act(async () => {
			resolveFirst(first.response);
			first.push(portion("old"));
		});
		expect(result.current.groups.map((group) => group.catalog.name)).toEqual(["new"]);
		expect(first.reader.cancel).toHaveBeenCalled();
		expect(first.reader.releaseLock).toHaveBeenCalledTimes(1);
		await act(async () => second.push({ type: "complete", failedCatalogs: [] }));
		expect(result.current.status).toBe("complete");
	});

	test.each(["close", "workspace", "material", "reference"])(
		"discards late chunks after %s changes",
		async (change) => {
			const first = stream();
			const second = stream();
			mockFetcher.mockResolvedValueOnce(first.response).mockResolvedValueOnce(second.response);
			const { result, rerender, unmount } = renderHook(({ open, current }) => useMaterialUsages(open, current), {
				initialProps: { open: true, current: request },
			});
			await act(async () => first.push(portion()));
			const current =
				change === "workspace"
					? { ...request, workspacePath: "/new" }
					: change === "material"
						? { ...request, material: { ...request.material, path: "tools/fragments/another.md" } }
						: change === "reference"
							? { ...request, selectionReference: { ...request.selectionReference, scope: undefined } }
							: request;
			rerender({ open: change !== "close", current });
			expect(result.current.groups).toEqual([]);
			expect(first.reader.cancel).toHaveBeenCalled();
			await act(async () => first.push({ type: "complete", failedCatalogs: [] }));
			if (change !== "close") {
				expect(result.current.status).toBe("loading");
				await act(async () => second.push(portion("new", current)));
				expect(result.current.groups.map((group) => group.catalog.name)).toEqual(["new"]);
			}
			unmount();
			await waitFor(() => expect(first.reader.releaseLock).toHaveBeenCalledTimes(1));
		},
	);

	test.each(["eof", "broken", "invalid-complete", "wrong-coverage"])(
		"ends %s as partial while preserving previous rows",
		async (failure) => {
			const first = stream();
			mockFetcher.mockResolvedValue(first.response);
			const current = { ...request, coverage: { type: "catalog" as const, catalogName: "docs" } };
			const { result } = renderHook(() => useMaterialUsages(true, current));
			await act(async () => first.push(portion("docs", current)));
			await act(async () => {
				if (failure === "eof") first.close();
				else if (failure === "broken") first.raw("{broken json}\n");
				else if (failure === "invalid-complete")
					first.push({
						type: "complete",
						failedCatalogs: [{ name: "unverified", title: "Unverified", pathname: "/unverified" }],
					});
				else first.push(portion("other", current));
			});
			expect(result.current.status).toBe("partial");
			expect(result.current.groups.map((group) => group.catalog.name)).toEqual(["docs"]);
			expect(ErrorConfirmService.notify).toHaveBeenCalledTimes(1);
			expect(first.reader.releaseLock).toHaveBeenCalledTimes(1);
		},
	);

	test("keeps catalog and row identities in first arrival order", async () => {
		const first = stream();
		mockFetcher.mockResolvedValue(first.response);
		const { result } = renderHook(() => useMaterialUsages(true, request));
		await act(async () => {
			first.push(portion("other"));
			first.push(portion("docs"));
			first.push(portion("other"));
		});
		expect(result.current.groups.map((group) => group.catalog.name)).toEqual(["other", "docs"]);
		expect(result.current.groups.map((group) => group.items.length)).toEqual([1, 1]);
		await act(async () => first.push({ type: "complete", failedCatalogs: [] }));
		expect(result.current.status).toBe("complete");
	});

	test("merges lookup aliases by catalog, article path and language while retaining selection evidence", async () => {
		const first = stream();
		mockFetcher.mockResolvedValue(first.response);
		const { result } = renderHook(() => useMaterialUsages(true, request));
		const explicit = portion();
		const unscoped = portion("docs", request, { kind: "fragment", id: "shared", lookedUpIn: "tools" });
		const translated: MaterialUsageItem = {
			...unscoped.items[0],
			article: { ...unscoped.items[0].article, language: ContentLanguage.en, pathname: "/docs/en/a" },
			target: {
				...unscoped.items[0].target,
				consumer: { ...unscoped.items[0].target.consumer, language: ContentLanguage.en },
			},
		};
		const another: MaterialUsageItem = {
			...explicit.items[0],
			article: { ...explicit.items[0].article, path: "docs/b.md", pathname: "/docs/b" },
			target: {
				...explicit.items[0].target,
				consumer: { ...explicit.items[0].target.consumer, articlePath: "docs/b.md" },
			},
		};
		await act(async () => first.push(explicit));
		await act(async () => {
			first.push(portion("other"));
			first.push({ ...unscoped, items: [...unscoped.items, translated, another, translated] });
		});
		expect(result.current.groups.map((group) => group.catalog.name)).toEqual(["docs", "other"]);
		const rows = result.current.groups[0].items;
		expect(rows.map((row) => [row.article.path, row.article.language, row.article.pathname])).toEqual([
			["docs/a.md", "none", "/docs/a"],
			["docs/a.md", "en", "/docs/en/a"],
			["docs/b.md", "none", "/docs/b"],
		]);
		expect(rows[0].target.material).toEqual(request.material);
		expect(rows[0].target.selectionReference).toEqual(request.selectionReference);
		expect(rows[0].target.chain[0].reference).toEqual({ kind: "fragment", id: "shared", lookedUpIn: "tools" });
		await act(async () => first.push({ type: "complete", failedCatalogs: [] }));
		expect(result.current.groups[0].items).toEqual(rows);
	});

	test("starts a fresh empty pass after a partial opening and ignores its delayed data", async () => {
		const first = stream();
		const second = stream();
		mockFetcher.mockResolvedValueOnce(first.response).mockResolvedValueOnce(second.response);
		const { result, rerender } = renderHook(({ open }) => useMaterialUsages(open, request), {
			initialProps: { open: true },
		});
		await act(async () =>
			first.push({
				type: "partial",
				failedCatalogs: [{ name: "cold", title: "Cold", pathname: "/gitlab.example/team/cold/next/-/" }],
			}),
		);
		expect(result.current).toMatchObject({
			status: "partial",
			groups: [],
			failedCatalogs: [{ name: "cold", title: "Cold", pathname: "/gitlab.example/team/cold/next/-/" }],
		});
		rerender({ open: false });
		expect(result.current).toEqual({ status: "idle", groups: [], failedCatalogs: [] });
		rerender({ open: true });
		expect(result.current).toMatchObject({ status: "loading", groups: [], failedCatalogs: [] });
		await act(async () => {
			first.push(portion("old"));
			second.push({ type: "complete", failedCatalogs: [] });
		});
		expect(result.current).toMatchObject({ status: "complete", groups: [], failedCatalogs: [] });
		expect(mockFetcher).toHaveBeenCalledTimes(2);
		expect(first.reader.releaseLock).toHaveBeenCalledTimes(1);
		expect(second.reader.releaseLock).toHaveBeenCalledTimes(1);
	});

	test("keeps a completed opening stable without refetching when later chunks or rerenders arrive", async () => {
		const first = stream();
		mockFetcher.mockResolvedValue(first.response);
		const { result, rerender } = renderHook(({ current }) => useMaterialUsages(true, current), {
			initialProps: { current: request },
		});
		await act(async () => {
			first.push(portion());
			first.push({ type: "complete", failedCatalogs: [] });
		});
		const held = result.current;
		await act(async () => {
			first.push(portion("late"));
			first.push({ type: "partial", failedCatalogs: [{ name: "late", title: "Late", pathname: "/late" }] });
		});
		rerender({ current: { ...request, material: { ...request.material } } });
		expect(result.current).toBe(held);
		expect(mockFetcher).toHaveBeenCalledTimes(1);
		expect(result.current.groups.map((group) => group.catalog.name)).toEqual(["docs"]);
	});

	test("ignores a rejected response after its opening unmounts", async () => {
		let reject: (error: Error) => void;
		mockFetcher.mockImplementationOnce(
			() =>
				new Promise((_resolve, rejectResponse) => {
					reject = rejectResponse;
				}),
		);
		const { unmount } = renderHook(() => useMaterialUsages(true, request));
		const signal = mockFetcher.mock.calls[0].at(-1) as AbortSignal;
		unmount();
		await act(async () => reject(new DOMException("Old connection", "NetworkError")));
		expect(signal.aborted).toBe(true);
		expect(ErrorConfirmService.notify).not.toHaveBeenCalled();
	});

	test("routes unexpected client errors to CommandFailed", async () => {
		const cause = new TypeError("Programming error");
		mockFetcher.mockRejectedValue(cause);
		const { result } = renderHook(() => useMaterialUsages(true, request));
		await waitFor(() => expect(result.current.status).toBe("partial"));
		expect(ErrorConfirmService.notify).toHaveBeenCalledWith(
			expect.objectContaining({ cause, props: expect.objectContaining({ errorCode: ErrorCode.CommandFailed }) }),
		);
	});

	test("releases an errored reader when cancelling it rejects with the same transport failure", async () => {
		const error = new DOMException("Connection closed", "NetworkError");
		const reader = {
			read: jest
				.fn()
				.mockResolvedValueOnce({
					value: new TextEncoder().encode(`${JSON.stringify(portion())}\n`),
					done: false,
				})
				.mockRejectedValueOnce(error),
			cancel: jest.fn().mockRejectedValue(error),
			releaseLock: jest.fn(),
		};
		mockFetcher.mockResolvedValue({ ok: true, body: { getReader: () => reader } });
		const { result } = renderHook(() => useMaterialUsages(true, request));
		await waitFor(() => expect(result.current.status).toBe("partial"));
		expect(result.current.groups[0].items).toHaveLength(1);
		expect(ErrorConfirmService.notify).toHaveBeenCalledTimes(1);
		expect(reader.releaseLock).toHaveBeenCalledTimes(1);
	});

	test("does not notify twice when reader.cancel rejects with a different error after a stream failure", async () => {
		const reader = {
			read: jest.fn().mockRejectedValueOnce(new SyntaxError("bad ndjson")),
			cancel: jest.fn().mockRejectedValueOnce(new Error("teardown failure")),
			releaseLock: jest.fn(),
		};
		mockFetcher.mockResolvedValue({ ok: true, body: { getReader: () => reader } });
		const { result } = renderHook(() => useMaterialUsages(true, request));
		await waitFor(() => expect(result.current.status).toBe("partial"));
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(ErrorConfirmService.notify).toHaveBeenCalledTimes(1);
		expect(reader.releaseLock).toHaveBeenCalledTimes(1);
	});

	test.each(["complete", "partial"] as const)(
		"ignores reader.cancel rejection after terminal %s event",
		async (terminal) => {
			const terminalError =
				terminal === "partial" ? serializeError(new DefaultError("Expected partial error")) : undefined;
			const reader = {
				read: jest
					.fn()
					.mockResolvedValueOnce({
						value: new TextEncoder().encode(
							`${JSON.stringify({ type: terminal, failedCatalogs: [], ...(terminalError ? { error: terminalError } : {}) })}\n`,
						),
						done: false,
					})
					.mockResolvedValueOnce({ value: undefined, done: true }),
				cancel: jest.fn().mockRejectedValueOnce(new Error("teardown failure")),
				releaseLock: jest.fn(),
			};
			mockFetcher.mockResolvedValue({ ok: true, body: { getReader: () => reader } });
			const { result } = renderHook(() => useMaterialUsages(true, request));
			await waitFor(() => expect(result.current.status).toBe(terminal));
			await new Promise((resolve) => setTimeout(resolve, 0));
			expect(ErrorConfirmService.notify).toHaveBeenCalledTimes(terminal === "partial" ? 1 : 0);
			if (terminalError) expect(ErrorConfirmService.notify).toHaveBeenCalledWith(terminalError);
			expect(reader.releaseLock).toHaveBeenCalledTimes(1);
		},
	);
});
