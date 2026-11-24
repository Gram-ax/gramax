import type { CatalogLogo } from "@core-ui/ContextServices/CatalogLogoService/catalogLogoHooks";
import { ClientCacheZone, clientCache } from "@core-ui/cache/ClientCache";
import { act, renderHook, waitFor } from "@testing-library/react";
import useCachedLogo, { type CatalogLogoSource } from "./useCachedLogo";

const createObjectUrl = jest.fn<string, [Blob]>();
const revokeObjectUrl = jest.fn<void, [string]>();

beforeAll(() => {
	globalThis.URL.createObjectURL = createObjectUrl;
	globalThis.URL.revokeObjectURL = revokeObjectUrl;
});

beforeEach(() => {
	clientCache.clear(ClientCacheZone.CatalogLogo);
	createObjectUrl.mockReset();
	revokeObjectUrl.mockReset();
	createObjectUrl.mockReturnValueOnce("blob:first").mockReturnValueOnce("blob:second");
});

const deferred = <T>() => {
	let resolve: (value: T) => void;
	const promise = new Promise<T>((r) => {
		resolve = r;
	});
	return { promise, resolve };
};

const renderLogo = (fetchLogo: () => Promise<CatalogLogoSource | null>, initialKey = "a") => {
	const renders: (CatalogLogo | null)[] = [];
	const hook = renderHook(
		({ logoKey }) => {
			const logo = useCachedLogo(logoKey, fetchLogo);
			renders.push(logo);
			return logo;
		},
		{ initialProps: { logoKey: initialKey } },
	);
	return { ...hook, renders };
};

describe("useCachedLogo", () => {
	test("a remounted consumer renders the logo on its first render without fetching again", async () => {
		const fetchLogo = jest.fn(async (): Promise<CatalogLogoSource> => new Blob(["logo"]));

		const first = renderLogo(fetchLogo);
		await waitFor(() => expect(first.result.current).toEqual({ src: "blob:first" }));
		first.unmount();
		const second = renderLogo(fetchLogo);

		expect(second.renders[0]).toEqual({ src: "blob:first" });
		expect(fetchLogo).toHaveBeenCalledTimes(1);
		expect(revokeObjectUrl).not.toHaveBeenCalled();
	});

	test("consumers of one key share one fetch and one blob URL", async () => {
		const request = deferred<CatalogLogoSource | null>();
		const fetchLogo = jest.fn(() => request.promise);

		const first = renderLogo(fetchLogo);
		const second = renderLogo(fetchLogo);
		await act(async () => request.resolve(new Blob(["logo"])));

		expect(first.result.current).toEqual({ src: "blob:first" });
		expect(second.result.current).toEqual({ src: "blob:first" });
		expect(fetchLogo).toHaveBeenCalledTimes(1);
		expect(createObjectUrl).toHaveBeenCalledTimes(1);
	});

	test("remembers that a catalog has no logo", async () => {
		const fetchLogo = jest.fn(async (): Promise<CatalogLogoSource | null> => null);

		const first = renderLogo(fetchLogo);
		await waitFor(() => expect(clientCache.get<CatalogLogo | null>(ClientCacheZone.CatalogLogo, "a")).toBeNull());
		first.unmount();
		const second = renderLogo(fetchLogo);

		expect(second.result.current).toBeNull();
		expect(fetchLogo).toHaveBeenCalledTimes(1);
	});

	test("keeps the previous logo while a new key is resolving", async () => {
		const dark = deferred<CatalogLogoSource | null>();
		const { renders, rerender, result } = renderLogo(
			jest.fn().mockResolvedValueOnce({ emoji: "☀️" }).mockReturnValueOnce(dark.promise),
			"light",
		);
		await waitFor(() => expect(result.current).toEqual({ emoji: "☀️" }));

		renders.length = 0;
		rerender({ logoKey: "dark" });

		expect(renders).not.toContainEqual(null);
		expect(result.current).toEqual({ emoji: "☀️" });

		await act(async () => dark.resolve({ emoji: "🌙" }));
		expect(result.current).toEqual({ emoji: "🌙" });
	});

	test("a cleared cache releases the blob URL and loads the logo again", async () => {
		const fetchLogo = jest.fn(async (): Promise<CatalogLogoSource> => new Blob(["logo"]));
		const { result } = renderLogo(fetchLogo);
		await waitFor(() => expect(result.current).toEqual({ src: "blob:first" }));

		act(() => clientCache.clear());

		expect(revokeObjectUrl).toHaveBeenCalledWith("blob:first");
		await waitFor(() => expect(result.current).toEqual({ src: "blob:second" }));
		expect(fetchLogo).toHaveBeenCalledTimes(2);
	});
});
