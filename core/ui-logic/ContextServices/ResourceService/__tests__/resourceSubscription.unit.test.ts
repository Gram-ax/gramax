import { ResourceNotFoundError } from "@core-ui/ContextServices/ResourceService/errors";
import { useGetResource } from "@core-ui/ContextServices/ResourceService/hooks/useGetResource";
import type { ResourceServiceType } from "@core-ui/ContextServices/ResourceService/ResourceService";
import ResourceService from "@core-ui/ContextServices/ResourceService/ResourceService";
import {
	ResourceServiceContext,
	ResourceStoreProvider,
	type ResourceStoreProviderProps,
	useResourceStoreContext,
} from "@core-ui/ContextServices/ResourceService/store/ResourceStore.provider";
import {
	getNoParentResource,
	loadExternalData,
	loadInternalData,
} from "@core-ui/ContextServices/ResourceService/utils/utils";
import { act, render } from "@testing-library/react";
import { createElement, Fragment, type ReactElement } from "react";

jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => {
	const creator = {};
	const getCreator = () => creator;
	return { useApiUrlCreator: getCreator, useGetApiUrlCreator: () => getCreator };
});

jest.mock("@core-ui/ContextServices/ResourceService/utils/utils", () => {
	const { LfsPointerError } = jest.requireActual("@core-ui/ContextServices/ResourceService/errors");
	return {
		checkLfsPointer: (buffer: Buffer, src: string) =>
			buffer.toString() === "lfs-pointer" ? new LfsPointerError(src) : undefined,
		loadInternalData: jest.fn(() => new Promise(() => {})),
		loadExternalData: jest.fn(() => new Promise(() => {})),
		getNoParentResource: jest.fn(() => new Promise(() => {})),
	};
});

interface ProbeReport {
	renders: number;
	buffers: string[];
}

const reports = new Map<string, ProbeReport>();

const reportFor = (src: string): ProbeReport => {
	if (!reports.has(src)) reports.set(src, { renders: 0, buffers: [] });
	return reports.get(src);
};

const Probe = ({ src }: { src: string }): ReactElement => {
	reportFor(src).renders += 1;
	useGetResource((buffer) => {
		reportFor(src).buffers.push(buffer?.toString());
	}, src);
	return null;
};

const printCallbackResolvers: (() => void)[] = [];
const printCallbackSources: string[] = [];

const PrintProbe = ({ src = "a.png" }: { src?: string }): ReactElement => {
	useGetResource(
		() =>
			new Promise((resolve) => {
				printCallbackSources.push(src);
				printCallbackResolvers.push(resolve);
			}),
		src,
		undefined,
		true,
		true,
	);
	return null;
};

let storeApi: ReturnType<typeof useResourceStoreContext>;
let serviceValues: ResourceServiceType[] = [];

const Capture = (): ReactElement => {
	storeApi = useResourceStoreContext();
	serviceValues.push(ResourceService.value);
	return null;
};

const Harness = (): ReactElement =>
	createElement(
		ResourceStoreProvider,
		null,
		createElement(
			Fragment,
			null,
			createElement(Capture),
			createElement(Probe, { src: "a.png" }),
			createElement(Probe, { src: "b.png" }),
		),
	);

const SingleResourceHarness = ({ id }: { id: string }): ReactElement => {
	const providerProps = { id } as ResourceStoreProviderProps;
	return createElement(
		ResourceStoreProvider,
		providerProps,
		createElement(Fragment, null, createElement(Capture), createElement(Probe, { src: "a.png" })),
	);
};

const PrintHarness = (): ReactElement =>
	createElement(
		ResourceStoreProvider,
		null,
		createElement(Fragment, null, createElement(Capture), createElement(PrintProbe)),
	);

const MultiPrintHarness = (): ReactElement =>
	createElement(
		ResourceStoreProvider,
		null,
		createElement(
			Fragment,
			null,
			createElement(Capture),
			createElement(PrintProbe, { src: "a.png" }),
			createElement(PrintProbe, { src: "b.png" }),
		),
	);

const lastResourceRequest = () => {
	const { id, provider, articleScope, catalogName, src } = jest.mocked(loadInternalData).mock.calls.at(-1)[0];
	return { id, provider, articleScope, catalogName, src };
};

beforeEach(() => {
	reports.clear();
	serviceValues = [];
	storeApi = undefined;
	printCallbackResolvers.length = 0;
	printCallbackSources.length = 0;
	ResourceService.pendingLoads.clear();
	jest.mocked(loadInternalData)
		.mockReset()
		.mockImplementation(() => new Promise(() => {}));
});

describe("resource delivery", () => {
	it("delivers an arriving resource without rerendering unrelated consumers", () => {
		render(createElement(Harness));
		const rendersBefore = [reportFor("a.png").renders, reportFor("b.png").renders];

		act(() => storeApi.getState().update("a.png", Buffer.from("a-bytes")));

		expect(reportFor("a.png").buffers).toEqual(["a-bytes"]);
		expect(reportFor("b.png").buffers).toEqual([]);
		expect([reportFor("a.png").renders, reportFor("b.png").renders]).toEqual(rendersBefore);
	});

	it("keeps the service context identity when a resource arrives", () => {
		render(createElement(Harness));
		const value = serviceValues.at(-1);

		act(() => storeApi.getState().update("a.png", Buffer.from("a-bytes")));

		expect(serviceValues.at(-1)).toBe(value);
		expect(value.data["a.png"].toString()).toBe("a-bytes");
	});

	it("does not redeliver identical bytes after cache invalidation", () => {
		render(createElement(Harness));

		act(() => storeApi.getState().update("a.png", Buffer.from("a-bytes")));
		act(() => storeApi.getState().clear());
		act(() => storeApi.getState().update("a.png", Buffer.from("a-bytes")));

		expect(reportFor("a.png").buffers).toEqual(["a-bytes"]);

		act(() => storeApi.getState().update("a.png", Buffer.from("changed-bytes")));
		expect(reportFor("a.png").buffers).toEqual(["a-bytes", "changed-bytes"]);
	});

	it("delivers identical bytes again once a load in between failed", async () => {
		render(createElement(Harness));
		act(() => storeApi.getState().update("a.png", Buffer.from("a-bytes")));

		jest.mocked(loadInternalData).mockResolvedValueOnce({ error: new ResourceNotFoundError("a.png") });
		act(() => storeApi.getState().clear());
		await act(() => Promise.resolve());
		act(() => storeApi.getState().update("a.png", Buffer.from("a-bytes")));

		expect(reportFor("a.png").buffers).toStrictEqual(["a-bytes", undefined, "a-bytes"]);
	});

	it("does not redeliver an LFS pointer when another resource arrives", () => {
		render(createElement(Harness));

		act(() => storeApi.getState().update("a.png", Buffer.from("lfs-pointer")));
		act(() => storeApi.getState().update("b.png", Buffer.from("b-bytes")));

		expect(reportFor("a.png").buffers).toStrictEqual([undefined]);
	});

	it("asks for the resources of a fragment within its article scope", async () => {
		const props = { id: "qqqq", provider: "fragment", articleScope: "workspace" } as ResourceStoreProviderProps;
		render(createElement(ResourceStoreProvider, props, createElement(Probe, { src: "a.png" })));
		await act(() => Promise.resolve());

		expect(lastResourceRequest()).toEqual({
			id: "qqqq",
			provider: "fragment",
			articleScope: "workspace",
			src: "a.png",
		});
	});

	it("reloads a resource when only the fragment's article scope changes", async () => {
		const ScopedHarness = ({ articleScope }: { articleScope?: string }): ReactElement =>
			createElement(
				ResourceStoreProvider,
				{ id: "qqqq", provider: "fragment", articleScope } as ResourceStoreProviderProps,
				createElement(Probe, { src: "a.png" }),
			);
		const view = render(createElement(ScopedHarness, {}));
		await act(() => Promise.resolve());

		view.rerender(createElement(ScopedHarness, { articleScope: "workspace" }));
		await act(() => Promise.resolve());

		expect(lastResourceRequest()).toEqual({
			id: "qqqq",
			provider: "fragment",
			articleScope: "workspace",
			src: "a.png",
		});
	});

	it("asks for them in the catalog the fragment was looked up in, when that is not the current one", async () => {
		const props = { id: "inner", provider: "fragment", articleCatalog: "tools" } as ResourceStoreProviderProps;
		render(createElement(ResourceStoreProvider, props, createElement(Probe, { src: "a.png" })));
		await act(() => Promise.resolve());

		expect(lastResourceRequest()).toEqual({
			id: "inner",
			provider: "fragment",
			articleScope: undefined,
			catalogName: "tools",
			src: "a.png",
		});
	});

	it("ignores a late response from the previous resource scope", async () => {
		const resolveById = new Map<string, (result: { buffer: Buffer }) => void>();
		let previousScopeSignal: AbortSignal;
		jest.mocked(loadInternalData).mockImplementation(
			({ id, signal }) =>
				new Promise((resolve) => {
					if (id === "catalog-a") previousScopeSignal = signal;
					resolveById.set(id, resolve);
				}),
		);
		const view = render(createElement(SingleResourceHarness, { id: "catalog-a" }));

		view.rerender(createElement(SingleResourceHarness, { id: "catalog-b" }));
		await act(() => Promise.resolve());
		expect(previousScopeSignal.aborted).toBe(true);
		await act(() => {
			resolveById.get("catalog-a")({ buffer: Buffer.from("a-bytes") });
			return Promise.resolve();
		});
		await act(() => {
			resolveById.get("catalog-b")({ buffer: Buffer.from("b-bytes") });
			return Promise.resolve();
		});

		expect(storeApi.getState().data["a.png"].toString()).toBe("b-bytes");
		expect(reportFor("a.png").buffers).toEqual(["b-bytes"]);
	});

	it("keeps print waiting when an invalidated callback finishes late", async () => {
		render(createElement(PrintHarness));
		act(() => storeApi.getState().update("a.png", Buffer.from("a-bytes")));
		act(() => storeApi.getState().clear());
		act(() => storeApi.getState().update("a.png", Buffer.from("a-bytes")));
		expect(printCallbackResolvers).toHaveLength(2);

		let finished = false;
		const wait = ResourceService.waitForAllLoads().then(() => {
			finished = true;
		});
		await act(async () => {
			printCallbackResolvers[0]();
			await Promise.resolve();
		});
		expect(finished).toBe(false);

		await act(async () => {
			printCallbackResolvers[1]();
			await wait;
		});
		expect(finished).toBe(true);
	});

	it("does not redeliver print resources after an unrelated store update", () => {
		render(createElement(MultiPrintHarness));

		act(() => storeApi.getState().update("a.png", Buffer.from("a-bytes")));
		act(() => storeApi.getState().update("b.png", Buffer.from("b-bytes")));

		expect(printCallbackSources).toEqual(["a.png", "b.png"]);
	});

	it("finishes the current print generation when its consumer unmounts", async () => {
		const view = render(createElement(PrintHarness));
		act(() => storeApi.getState().update("a.png", Buffer.from("a-bytes")));
		act(() => storeApi.getState().clear());

		view.unmount();
		await act(() => Promise.resolve());

		expect(ResourceService.pendingLoads.size).toBe(0);
	});
});

test("uses the host loader without requiring an embedded flag", async () => {
	const loadResource = jest.fn(async () => ({ buffer: Buffer.from("host bytes") }));
	const value = { loadResource } as unknown as ResourceServiceType;
	render(
		createElement(
			ResourceStoreProvider,
			null,
			createElement(ResourceServiceContext.Provider, { value }, createElement(Probe, { src: "host.png" })),
		),
	);
	await act(() => Promise.resolve());
	expect(reportFor("host.png").buffers).toEqual(["host bytes"]);
	expect(loadResource).toHaveBeenCalledWith("host.png", { haveParentPath: true, signal: expect.any(AbortSignal) });
	expect(loadInternalData).not.toHaveBeenCalled();
});

test("the article service routes external and absolute resources and forwards cancellation", async () => {
	render(createElement(ResourceStoreProvider, null, createElement(Capture)));
	const service = serviceValues.at(-1);
	const signal = new AbortController().signal;
	jest.mocked(loadExternalData).mockResolvedValueOnce({ buffer: Buffer.from("external") });
	jest.mocked(getNoParentResource).mockResolvedValueOnce({ buffer: Buffer.from("absolute") });
	expect((await service.loadResource("https://example.org/image.png", { signal })).buffer.toString()).toBe(
		"external",
	);
	expect(loadExternalData).toHaveBeenCalledWith("https://example.org/image.png", signal);
	expect((await service.loadResource("image.png", { haveParentPath: false, signal })).buffer.toString()).toBe(
		"absolute",
	);
	expect(getNoParentResource).toHaveBeenCalledWith(
		expect.objectContaining({ value: "image.png" }),
		expect.anything(),
		signal,
	);
	expect(loadInternalData).not.toHaveBeenCalled();
});
