import ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import FetchService from "@core-ui/ApiServices/FetchService";
import type FetchResponse from "@core-ui/ApiServices/Types/FetchResponse";
import ResourceService from "@core-ui/ContextServices/ResourceService/ResourceService";
import enqueueVideoFileMove from "@ext/markdown/elements/video/edit/logic/videoFileQueue";
import useCatalogVideoRequests from "@ext/markdown/elements/video/render/logic/useCatalogVideoRequests";
import { renderHook } from "@testing-library/react";

let mockApiUrlCreator: ApiUrlCreator;
let mockWorkspacePath = "/workspaces/first";

jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => {
	const getCreator = () => {
		return mockApiUrlCreator;
	};
	return { useApiUrlCreator: getCreator, useGetApiUrlCreator: () => getCreator };
});
jest.mock("@core-ui/ContextServices/ResourceService/ResourceService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { value: { id: undefined, provider: undefined } },
}));
jest.mock("@core-ui/ContextServices/ResourceService/store/ResourceStore.provider", () => ({
	useResourceStore: (select: (state: object) => unknown) => select({ articleScope: null, articleCatalog: null }),
}));
jest.mock("@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider", () => ({
	useCatalogPropsStore: (select: (state: object) => unknown) => select({ data: { name: "docs" } }),
}));

jest.mock("@core-ui/ContextServices/Workspace", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { current: () => ({ path: mockWorkspacePath }) },
}));

describe("useCatalogVideoRequests", () => {
	test("plays and downloads an embedded video without catalog requests", async () => {
		mockApiUrlCreator = new ApiUrlCreator("", "", "");
		const resources = ResourceService.value;
		Object.assign(resources, {
			isEmbedded: true,
			videoDownloadUrl: () => "data:video/mp4;base64,AA==",
			getResource: async () => ({ buffer: Buffer.from([0]) }),
		});
		try {
			const { result } = renderHook(() => useCatalogVideoRequests("resources/clip.mp4"));
			const signal = new AbortController().signal;
			await expect(result.current.getUrl(signal)).resolves.toEqual({
				source: { kind: "file", url: "data:video/mp4;base64,AA==" },
				fromCache: false,
			});
			expect((await result.current.download(signal)).size).toBe(1);
		} finally {
			delete resources.isEmbedded;
			delete resources.videoDownloadUrl;
			delete resources.getResource;
		}
	});
	test("uses an explicitly streamable widget video as a native media source", async () => {
		mockApiUrlCreator = new ApiUrlCreator("", "", "");
		const resources = ResourceService.value;
		const stream = { url: "https://ges.example/widget-video", check: jest.fn(), setRetry: jest.fn() };
		const getResource = jest.fn();
		Object.assign(resources, { isEmbedded: true, videoStream: () => stream, getResource });
		try {
			const { result } = renderHook(() => useCatalogVideoRequests("./clip.webm"));
			await expect(result.current.getUrl(new AbortController().signal)).resolves.toEqual({
				source: { kind: "file", url: stream.url },
				fromCache: false,
				stream,
			});
			expect(getResource).not.toHaveBeenCalled();
		} finally {
			delete resources.isEmbedded;
			delete resources.videoStream;
			delete resources.getResource;
		}
	});

	test.each([
		[
			"a file behind an API address is downloaded: no server answers it for the player in the web editor",
			"/api/widgets/getResource?id=1",
			{ kind: "download" },
		],
		["a file the host cannot address is unavailable", "", { kind: "unavailable" }],
	])("embedded video: %s", async (_name, url, source) => {
		mockApiUrlCreator = new ApiUrlCreator("", "", "");
		const resources = ResourceService.value;
		Object.assign(resources, { isEmbedded: true, videoDownloadUrl: () => url });
		try {
			const { result } = renderHook(() => useCatalogVideoRequests("./clip.webm"));
			await expect(result.current.getUrl(new AbortController().signal)).resolves.toEqual({
				source,
				fromCache: false,
			});
		} finally {
			delete resources.isEmbedded;
			delete resources.videoDownloadUrl;
		}
	});
	test("changes with the workspace: the same catalog and path there name another file", () => {
		mockApiUrlCreator = new ApiUrlCreator("", "docs", "docs/article.md");
		const { result, rerender } = renderHook(() => useCatalogVideoRequests("./clip.mp4"));
		const first = result.current;

		mockWorkspacePath = "/workspaces/second";
		rerender();

		expect(result.current.key).not.toBe(first.key);
	});

	test("asks for the link only once the file's queued move is over: a pasted block's file comes out of the trash first", async () => {
		mockApiUrlCreator = new ApiUrlCreator("", "docs", "docs/pasted.md");
		const fetch = jest
			.spyOn(FetchService, "fetch")
			.mockResolvedValue({ ok: true, json: async () => ({ kind: "download" }) } as FetchResponse);
		let restored = () => {};
		void enqueueVideoFileMove(
			{ articlePath: "docs/pasted.md" },
			"./clip.mp4",
			() => new Promise<void>((resolve) => (restored = resolve)),
		);

		const { result } = renderHook(() => useCatalogVideoRequests("./clip.mp4"));
		const source = result.current.getUrl(new AbortController().signal);
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(fetch).not.toHaveBeenCalled();

		restored();
		await expect(source).resolves.toEqual({ source: { kind: "download" }, fromCache: false });
		expect(fetch).toHaveBeenCalledTimes(1);
		fetch.mockRestore();
	});
});
