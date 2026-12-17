import FetchService from "@core-ui/ApiServices/FetchService";
import { ResourceNotFoundError, WidgetResourceUnavailableError } from "@core-ui/ContextServices/ResourceService/errors";
import WorkspaceService from "@core-ui/ContextServices/Workspace";
import { act, renderHook } from "@testing-library/react";
import { toast } from "@ui-kit/Toast";
import { useHomepageLayoutStore } from "../../store/homepageLayoutStore";
import { UNCATEGORIZED_ID } from "../../utils/homeLayoutTypes";
import { reportWidgetResourceError } from "./reportWidgetResourceError";
import { clearTextBlockResources, useTextBlockResources } from "./useTextBlockResources";
import { useWidgetAttachmentStatus } from "./widgetAttachmentStatus";

jest.mock("@core-ui/ApiServices/FetchService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: { fetch: jest.fn() },
}));
const mockApi = {
	getHomeWidgetResource: jest.fn(() => "get"),
	setHomeWidgetResource: jest.fn(() => "set"),
};
jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => ({
	useApiUrlCreator: () => mockApi,
}));
jest.mock("@core-ui/ContextServices/Workspace", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: { current: jest.fn(() => ({ path: "workspace" })) },
}));
jest.mock("@ui-kit/Toast", () => ({ toast: jest.fn() }));
jest.mock("@ext/localization/locale/translate", () => (key: string) => key);
const id = "12345678-1234-1234-1234-123456789abc";
const src = `./${id}/picture.png`;
const fetchMock = FetchService.fetch as jest.Mock;
const initialLayoutState = useHomepageLayoutStore.getState();
beforeEach(() => {
	jest.clearAllMocks();
	jest.mocked(WorkspaceService.current).mockReturnValue({ path: "workspace", name: "Workspace" });
	useHomepageLayoutStore.setState(initialLayoutState, true);
});

test("retries unavailable GES attachments even if their manifest entries are missing", async () => {
	jest.mocked(WorkspaceService.current).mockReturnValue({
		path: "workspace",
		name: "GES",
		enterprise: {
			gesUrl: "https://ges.example",
			widgetResourceVersions: {
				[id]: { "video.mp4": "version:2", "missing.png": "version:3" },
			},
		},
	});
	const video = `./${id}/video.mp4`;
	const missing = `./${id}/missing.png`;
	const { result } = renderHook(() => ({ ...useTextBlockResources(id), status: useWidgetAttachmentStatus() }));

	fetchMock
		.mockResolvedValueOnce({ ok: false, status: 404 })
		.mockResolvedValueOnce({ ok: false, status: 503 })
		.mockRejectedValueOnce(new TypeError("Connection lost"));
	await act(async () => {
		expect((await result.current.service.loadResource(missing)).error).toBeInstanceOf(ResourceNotFoundError);
		expect(result.current.status).toBeNull();
		expect((await result.current.service.loadResource(src)).error).toBeInstanceOf(WidgetResourceUnavailableError);
		expect((await result.current.service.getResource(video)).error).toBeInstanceOf(WidgetResourceUnavailableError);
	});
	expect(result.current.status).toMatchObject({ kind: "warning", title: "widget-attachments-unavailable" });
	expect(fetchMock.mock.calls.every((args) => args[4] === false)).toBe(true);

	fetchMock
		.mockResolvedValueOnce({ ok: true, buffer: async () => Buffer.from("image") })
		.mockResolvedValueOnce({ ok: false, status: 503 });
	await act(async () => result.current.status.retry.run());
	expect(result.current.store.getState().get(src)).toEqual(Buffer.from("image"));
	expect(result.current.status.kind).toBe("warning");
	expect(fetchMock).toHaveBeenCalledTimes(5);

	fetchMock.mockResolvedValueOnce({ ok: true, buffer: async () => Buffer.from("video") });
	await act(async () => result.current.status.retry.run());
	expect(result.current.store.getState().get(video)).toEqual(Buffer.from("video"));
	expect(result.current.status).toBeNull();
	expect(fetchMock).toHaveBeenCalledTimes(6);
});

test("checks that shared GES video answers a one-byte range using the viewer session", async () => {
	jest.mocked(WorkspaceService.current).mockReturnValue({
		path: "workspace",
		name: "GES",
		enterprise: {
			gesUrl: "https://ges.example",
			widgetResourceVersions: { [id]: { "video.mp4": "version:1" } },
		},
	});
	const cancel = jest.fn().mockResolvedValue(undefined);
	const fetch = jest.fn().mockResolvedValue({ ok: true, status: 206, body: { cancel } });
	const previousFetch = Object.getOwnPropertyDescriptor(globalThis, "fetch");
	Object.defineProperty(globalThis, "fetch", { configurable: true, value: fetch });
	try {
		const { result } = renderHook(() => useTextBlockResources(id));
		const video = result.current.service.videoStream(`./${id}/video.mp4`);
		expect(video.url).toBe(
			`https://ges.example/enterprise/config/workspace/layout/get-widget-resource?id=${id}&name=video.mp4`,
		);
		expect(result.current.service.videoStream(`./${id}/local.mp4`)).toBeUndefined();
		await expect(video.check(new AbortController().signal)).resolves.toBe("available");
		expect(fetch).toHaveBeenCalledWith(
			video.url,
			expect.objectContaining({ credentials: "include", headers: { Range: "bytes=0-0" } }),
		);
		expect(cancel).toHaveBeenCalled();
		expect(fetchMock).not.toHaveBeenCalled();
	} finally {
		if (previousFetch) Object.defineProperty(globalThis, "fetch", previousFetch);
		else Reflect.deleteProperty(globalThis, "fetch");
	}
});

test("retries both players for the same GES video and unregisters each independently", async () => {
	jest.mocked(WorkspaceService.current).mockReturnValue({
		path: "workspace",
		name: "GES",
		enterprise: {
			gesUrl: "https://ges.example",
			widgetResourceVersions: { [id]: { "video.mp4": "version:1" } },
		},
	});
	const { result } = renderHook(() => ({ ...useTextBlockResources(id), status: useWidgetAttachmentStatus() }));
	const path = `./${id}/video.mp4`;
	const first = result.current.service.videoStream(path);
	const second = result.current.service.videoStream(path);
	const firstRetry = jest.fn(async () => first.setRetry());
	const secondRetry = jest.fn(async () => {});

	act(() => {
		first.setRetry(firstRetry);
		second.setRetry(secondRetry);
	});
	await act(async () => result.current.status.retry.run());
	expect(firstRetry).toHaveBeenCalledTimes(1);
	expect(secondRetry).toHaveBeenCalledTimes(1);
	expect(result.current.status.kind).toBe("warning");

	await act(async () => result.current.status.retry.run());
	expect(firstRetry).toHaveBeenCalledTimes(1);
	expect(secondRetry).toHaveBeenCalledTimes(2);
	act(() => second.setRetry());
	expect(result.current.status).toBeNull();
});

const beginResourceEdit = () => {
	const sections = [
		{
			id: UNCATEGORIZED_ID,
			items: [
				{
					type: "widget" as const,
					widget: "content" as const,
					id,
					w: 2,
					h: 4,
					props: { document: { type: "doc", content: [{ type: "drawio", attrs: { src } }] } },
				},
			],
		},
	];
	useHomepageLayoutStore.setState({
		workspacePath: "workspace",
		views: { global: { sections }, personal: { sections } },
	});
	useHomepageLayoutStore.getState().beginEdit("global");
};

test("marks a file-only diagram edit as unsaved without changing the document", async () => {
	beginResourceEdit();
	const before = useHomepageLayoutStore.getState().views.global;
	const { result } = renderHook(() => useTextBlockResources(id));
	fetchMock.mockResolvedValueOnce({ ok: true, text: async () => src });
	await act(async () => {
		await result.current.service.setResource(src, "edited diagram", undefined, true);
	});
	expect(useHomepageLayoutStore.getState().views.global).toBe(before);
	expect(useHomepageLayoutStore.getState().hasUnsavedChanges()).toBe(true);
	act(() => useHomepageLayoutStore.getState().commitEdit());
	expect(useHomepageLayoutStore.getState().hasOverwrittenResources).toBe(false);
	expect(useHomepageLayoutStore.getState().hasUnsavedChanges()).toBe(false);
});

const insertPicture = (src: string) =>
	useHomepageLayoutStore.getState().updateWidget(id, {
		widget: "content",
		props: { document: { type: "doc", content: [{ type: "image", attrs: { src } }] } },
	});

test("undoing the insertion of a new upload leaves nothing unsaved", async () => {
	beginResourceEdit();
	const { result } = renderHook(() => useTextBlockResources(id));
	const uploaded = `./${id}/new.png`;
	fetchMock.mockResolvedValueOnce({ ok: true, text: async () => uploaded });
	await act(async () => {
		insertPicture(await result.current.service.setResource("new.png", Buffer.from("image")));
	});
	expect(useHomepageLayoutStore.getState().hasUnsavedChanges()).toBe(true);
	act(() => useHomepageLayoutStore.getState().undo());
	expect(useHomepageLayoutStore.getState().hasUnsavedChanges()).toBe(false);
});

test("a file rewritten in place stays unsaved after undoing the other edits", async () => {
	beginResourceEdit();
	const { result } = renderHook(() => useTextBlockResources(id));
	fetchMock.mockResolvedValueOnce({ ok: true, text: async () => src });
	await act(async () => {
		await result.current.service.setResource(src, "edited diagram", undefined, true);
		insertPicture(src);
	});
	act(() => useHomepageLayoutStore.getState().undo());
	expect(useHomepageLayoutStore.getState().hasUnsavedChanges()).toBe(true);
});

test("a failed attachment write does not mark the layout as changed", async () => {
	beginResourceEdit();
	const { result } = renderHook(() => useTextBlockResources(id));
	fetchMock.mockResolvedValueOnce({ ok: false });
	await expect(result.current.service.setResource(src, "edited", undefined, true)).rejects.toThrow();
	expect(useHomepageLayoutStore.getState().hasUnsavedChanges()).toBe(false);
});

test("a late attachment write cannot mark a new edit session as changed", async () => {
	beginResourceEdit();
	const { result } = renderHook(() => useTextBlockResources(id));
	let finish!: (response: unknown) => void;
	fetchMock.mockReturnValueOnce(
		new Promise((resolve) => {
			finish = resolve;
		}),
	);
	const writing = result.current.service.setResource(src, "edited", undefined, true);
	act(() => {
		useHomepageLayoutStore.getState().cancelEdit();
		useHomepageLayoutStore.getState().beginEdit("global");
	});
	await act(async () => {
		finish({ ok: true, text: async () => src });
		await writing;
	});
	expect(useHomepageLayoutStore.getState().hasUnsavedChanges()).toBe(false);
});

test("reloads bytes under the same attachment name after Cloud sync without remounting", async () => {
	const { result } = renderHook(() => useTextBlockResources(id));
	fetchMock.mockResolvedValueOnce({ ok: true, buffer: async () => Buffer.from("old") });
	expect((await result.current.service.getResource(src)).buffer.toString()).toBe("old");
	act(() => clearTextBlockResources());
	fetchMock.mockResolvedValueOnce({ ok: true, buffer: async () => Buffer.from("new") });
	expect((await result.current.service.getResource(src)).buffer.toString()).toBe("new");
});

test("does not let a request started before invalidation refill the cache with old bytes", async () => {
	const { result } = renderHook(() => useTextBlockResources(id));
	let finish: (response: unknown) => void;
	fetchMock.mockReturnValueOnce(
		new Promise((resolve) => {
			finish = resolve;
		}),
	);
	const loading = result.current.service.getResource(src);
	act(() => clearTextBlockResources());
	finish({ ok: true, buffer: async () => Buffer.from("old") });
	await loading;
	expect(result.current.service.getBuffer(src)).toBeUndefined();
});

test("uploads attachments and reads them again after remount", async () => {
	const bytes = Buffer.from([0, 255, 80, 78]);
	fetchMock.mockResolvedValueOnce({ ok: true, text: async () => src });
	const first = renderHook(() => useTextBlockResources(id));
	expect(await first.result.current.service.setResource("picture.png", bytes)).toBe(src);
	expect(mockApi.setHomeWidgetResource).toHaveBeenCalledWith("workspace", id, "picture.png", false);
	expect((await first.result.current.service.getResource(src)).buffer).toEqual(bytes);
	first.unmount();
	fetchMock.mockResolvedValueOnce({ ok: true, buffer: async () => bytes });
	const second = renderHook(() => useTextBlockResources(id));
	expect((await second.result.current.service.getResource(src)).buffer).toEqual(bytes);
	expect(mockApi.getHomeWidgetResource).toHaveBeenCalledWith("workspace", id, "picture.png");
});

test("blocks both regular uploads and forced overwrites in classic GES while retaining reads", async () => {
	jest.mocked(WorkspaceService.current).mockReturnValueOnce({
		path: "workspace",
		name: "GES",
		enterprise: { gesUrl: "https://ges.example" },
	});
	const overwrite = jest.fn();
	const legacy = "old-diagram.yaml";
	const existing = Buffer.from("old diagram");
	const { result } = renderHook(() =>
		useTextBlockResources(id, { [legacy]: existing.toString("base64") }, overwrite),
	);
	const bytes = Buffer.from("new file");
	await expect(result.current.service.setResource("new.png", bytes)).rejects.toThrow("widget-resources-disabled");
	await expect(result.current.service.setResource(legacy, bytes, undefined, true)).rejects.toThrow(
		"widget-resources-disabled",
	);
	expect(fetchMock).not.toHaveBeenCalled();
	expect(overwrite).not.toHaveBeenCalled();
	expect((await result.current.service.getResource(legacy)).buffer).toEqual(existing);
	fetchMock.mockResolvedValueOnce({ ok: true, buffer: async () => existing });
	expect((await result.current.service.getResource(src)).buffer).toEqual(existing);
	expect(mockApi.getHomeWidgetResource).toHaveBeenCalledWith("workspace", id, "picture.png");
});

test("keeps uploads enabled in GES Cloud", async () => {
	jest.mocked(WorkspaceService.current).mockReturnValueOnce({
		path: "workspace",
		name: "Cloud",
		enterprise: { gesUrl: "https://ges.example" },
		enterpriseCloud: { url: "https://cloud.example" },
	});
	fetchMock.mockResolvedValueOnce({ ok: true, text: async () => src });
	const { result } = renderHook(() => useTextBlockResources(id));
	await expect(result.current.service.setResource("picture.png", Buffer.from("cloud attachment"))).resolves.toBe(src);
	expect(mockApi.setHomeWidgetResource).toHaveBeenCalledWith("workspace", id, "picture.png", false);
});

test("rejects paths belonging to other widgets without fetching", async () => {
	const { result } = renderHook(() => useTextBlockResources(id));
	expect((await result.current.service.getResource("../private.png")).error).toBeDefined();
	expect(fetchMock).not.toHaveBeenCalled();
});

test("keeps uploaded files available for undo and passes forced edits to the backend", async () => {
	const { result } = renderHook(() => useTextBlockResources(id));
	fetchMock.mockResolvedValue({ ok: true, text: async () => src });
	await result.current.service.setResource(src, "edited", undefined, true);
	expect(mockApi.setHomeWidgetResource).toHaveBeenCalledWith("workspace", id, src, true);
	await result.current.service.deleteResource(src);
	expect((await result.current.service.getResource(src)).buffer.toString()).toBe("edited");
});

test("does not reuse cached files across workspaces", async () => {
	const { result, rerender } = renderHook(() => useTextBlockResources(id));
	result.current.service.update(src, Buffer.from("old"));
	jest.mocked(WorkspaceService.current).mockReturnValueOnce({ path: "other" } as ReturnType<
		typeof WorkspaceService.current
	>);
	rerender();
	expect(result.current.service.getBuffer(src)).toBeUndefined();
});

test("uploads images larger than the former embedded-resource limit", async () => {
	const { result } = renderHook(() => useTextBlockResources(id));
	fetchMock.mockResolvedValue({ ok: true, text: async () => src });
	const bytes = Buffer.alloc(2 * 1024 * 1024);
	expect(await result.current.service.setResource("large.png", bytes)).toBe(src);
	expect(fetchMock).toHaveBeenCalledTimes(1);
});

test("reports upload errors through the paste error handler", async () => {
	const { result } = renderHook(() => useTextBlockResources(id));
	fetchMock.mockRejectedValueOnce(new Error("Network unavailable"));
	await result.current.service.setResource("picture.png", Buffer.from("image")).catch(reportWidgetResourceError);
	expect(toast).toHaveBeenCalledWith("file-upload-failed-one", {
		status: "error",
		description: "Network unavailable",
	});
});

test("reads legacy image and video bytes without fetching or writing files", async () => {
	const image = "resources/hash/old.png";
	const video = "resources/hash/old.mp4";
	const legacy = {
		[image]: Buffer.from("old image").toString("base64"),
		[video]: Buffer.from("old video").toString("base64"),
	};
	const { result } = renderHook(() => useTextBlockResources(id, legacy));
	expect(result.current.service.getBuffer(image).toString()).toBe("old image");
	expect((await result.current.service.loadResource(image)).buffer.toString()).toBe("old image");
	expect(result.current.service.videoDownloadUrl(video)).toBe(`data:video/mp4;base64,${legacy[video]}`);
	result.current.service.clear();
	expect((await result.current.service.getResource(image)).buffer.toString()).toBe("old image");
	expect(fetchMock).not.toHaveBeenCalled();
});

test("edits a legacy diagram immutably and leaves its migration to layout saving", async () => {
	const src = "resources/hash/diagram.yaml";
	const original = { [src]: Buffer.from("before").toString("base64") };
	const update = jest.fn();
	const { result } = renderHook(() => useTextBlockResources(id, original, update));
	expect(await result.current.service.setResource(src, "after", undefined, true)).toBe(src);
	expect(update).toHaveBeenCalledWith({ [src]: Buffer.from("after").toString("base64") });
	expect(original[src]).toBe(Buffer.from("before").toString("base64"));
	expect(result.current.service.getBuffer(src).toString()).toBe("after");
	expect(fetchMock).not.toHaveBeenCalled();
});

test("keeps consecutive legacy diagram edits before React rerenders", async () => {
	const first = "resources/hash/first.yaml";
	const second = "resources/hash/second.yaml";
	const original = { [first]: "YQ==", [second]: "Yg==" };
	const update = jest.fn();
	const { result } = renderHook(() => useTextBlockResources(id, original, update));
	await result.current.service.setResource(first, "first edit", undefined, true);
	await result.current.service.setResource(second, "second edit", undefined, true);
	expect(update).toHaveBeenLastCalledWith({
		[first]: Buffer.from("first edit").toString("base64"),
		[second]: Buffer.from("second edit").toString("base64"),
	});
	expect(original).toEqual({ [first]: "YQ==", [second]: "Yg==" });
});

test("keeps the service while the widget re-renders with a fresh overwrite callback", () => {
	const { result, rerender } = renderHook(() => useTextBlockResources(id, undefined, () => {}));
	const first = result.current.service;
	rerender();
	expect(result.current.service).toBe(first);
});
