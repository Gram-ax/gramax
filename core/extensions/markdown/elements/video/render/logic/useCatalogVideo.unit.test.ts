import { getExecutingEnvironment } from "@app/resolveModule/env";
import { WidgetResourceUnavailableError } from "@core-ui/ContextServices/ResourceService/errors";
import { createResourceStore } from "@core-ui/ContextServices/ResourceService/store/ResourceStore";
import { ExistingResourceStoreProvider } from "@core-ui/ContextServices/ResourceService/store/ResourceStore.provider";
import useCatalogVideo from "@ext/markdown/elements/video/render/logic/useCatalogVideo";
import useCatalogVideoRequests, {
	type CatalogVideoRequests,
} from "@ext/markdown/elements/video/render/logic/useCatalogVideoRequests";
import videoLinkAnswers from "@ext/markdown/elements/video/render/logic/videoLinkAnswers";
import waitForVideoStream from "@ext/markdown/elements/video/render/logic/waitForVideoStream";
import { ticketSource, type VideoSource } from "@ext/media/model/VideoSource";
import { act, renderHook, waitFor } from "@testing-library/react";
import { createElement, type ReactNode, type SyntheticEvent } from "react";

jest.mock("@app/resolveModule/env", () => ({
	...jest.requireActual("@app/resolveModule/env"),
	getExecutingEnvironment: jest.fn(),
}));
jest.mock("@ext/markdown/elements/video/render/logic/useCatalogVideoRequests", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: jest.fn(),
}));
jest.mock("@ext/markdown/elements/video/render/logic/videoLinkAnswers", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: jest.fn(),
}));
jest.mock("@ext/markdown/elements/video/render/logic/waitForVideoStream", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: jest.fn(),
}));

const STREAM_URL = "https://ges.example/-/media/v/oid?exp=1&sig=abc";

const fresh = (source: VideoSource) => ({ source, fromCache: false });

const mockRequests = (source: VideoSource, fromCache = false) => {
	const requests: CatalogVideoRequests = {
		key: "key",
		getUrl: jest.fn().mockResolvedValue({ source, fromCache }),
		download: jest.fn().mockResolvedValue(new Blob(["video"])),
		addedFile: jest.fn(() => null),
	};
	jest.mocked(useCatalogVideoRequests).mockReturnValue(requests);
	return requests;
};

type Failure = { code: number; currentSrc?: string; currentTime?: number; paused?: boolean };

const failure = ({ code, currentSrc = STREAM_URL, currentTime = 0, paused = true }: Failure) =>
	({
		currentTarget: { currentSrc, currentTime, paused, error: { code, MEDIA_ERR_SRC_NOT_SUPPORTED: 4 } },
	}) as SyntheticEvent<HTMLVideoElement>;

const renderInEnv = (env: "tauri" | "web" | "docportal", source: VideoSource) => {
	jest.mocked(getExecutingEnvironment).mockReturnValue(env);
	const requests = mockRequests(source);
	return { requests, ...renderHook(() => useCatalogVideo("./clip.mp4", false)) };
};

beforeAll(() => {
	URL.createObjectURL = jest.fn(() => "blob:video");
	URL.revokeObjectURL = jest.fn();
});

afterEach(() => jest.clearAllMocks());

test("resumes a widget video when the home status retry delivers its bytes", async () => {
	const path = "./clip.mp4";
	const store = createResourceStore({});
	const requests = mockRequests({ kind: "download" });
	jest.mocked(requests.download).mockRejectedValueOnce(new WidgetResourceUnavailableError(path));
	const { result } = renderHook(() => useCatalogVideo(path, false), {
		wrapper: ({ children }: { children: ReactNode }) =>
			createElement(ExistingResourceStoreProvider, { store, children }),
	});

	await waitFor(() => expect(result.current.state.status).toBe("idle"));
	act(() => result.current.play());
	await waitFor(() => expect(result.current.state).toEqual({ status: "unavailable", retryInHomeStatus: true }));

	act(() => store.getState().update(path, Buffer.from("video")));
	await waitFor(() => expect(result.current.state).toEqual({ status: "ready", src: "blob:video", autoPlay: true }));
});

test("plays GES widget video directly and retries its stream without downloading the file", async () => {
	const url = "https://ges.example/widget-video";
	const stream = {
		url,
		check: jest.fn().mockResolvedValueOnce("unavailable").mockResolvedValueOnce("available"),
		setRetry: jest.fn<void, [retry?: () => Promise<void>]>(),
	};
	const requests = mockRequests({ kind: "file", url });
	jest.mocked(requests.getUrl).mockResolvedValue({ source: { kind: "file", url }, fromCache: false, stream });
	const { result } = renderHook(() => useCatalogVideo("./clip.mp4", false));
	await waitFor(() => expect(result.current.state.status).toBe("idle"));
	expect(stream.check).not.toHaveBeenCalled();

	act(() => result.current.play());
	await waitFor(() => expect(result.current.state).toMatchObject({ status: "ready", src: url, stream }));
	act(() => result.current.onError(failure({ code: 2, currentSrc: url, paused: false })));
	await waitFor(() => expect(result.current.state).toMatchObject({ status: "unavailable", retryInHomeStatus: true }));
	const retry = stream.setRetry.mock.calls.at(-1)?.[0];
	expect(retry).toEqual(expect.any(Function));
	await act(async () => retry());
	expect(result.current.state).toMatchObject({ status: "ready", src: url, autoPlay: true, stream });
	expect(stream.setRetry).toHaveBeenLastCalledWith();
	expect(requests.download).not.toHaveBeenCalled();
	expect(videoLinkAnswers).not.toHaveBeenCalled();
});

test("plays a staged widget video replacement when the shared clip has not started yet", async () => {
	const url = "https://ges.example/widget-video";
	const stream = { url, check: jest.fn(), setRetry: jest.fn() };
	const requests = mockRequests({ kind: "download" });
	jest.mocked(requests.getUrl).mockResolvedValueOnce({ source: { kind: "file", url }, fromCache: false, stream });
	const { result } = renderHook(() => useCatalogVideo("./clip.mp4", false));
	await waitFor(() => expect(result.current.state.status).toBe("idle"));

	act(() => result.current.play());
	await waitFor(() => expect(result.current.state).toEqual({ status: "ready", src: "blob:video", autoPlay: true }));
	expect(requests.download).toHaveBeenCalledTimes(1);
});

describe("a catalog video before it is played", () => {
	test("a streamed video asks for its first frame by a media fragment, not the whole file", async () => {
		const { result, requests } = renderInEnv("tauri", { kind: "file", url: STREAM_URL });

		await waitFor(() =>
			expect(result.current.state).toEqual({ status: "ready", src: `${STREAM_URL}#t=0.1`, autoPlay: false }),
		);
		expect(requests.download).not.toHaveBeenCalled();
	});

	test("a link renewed after a load error carries one fragment, and the cached link none", async () => {
		const { result, requests } = renderInEnv("tauri", { kind: "file", url: STREAM_URL });
		await waitFor(() => expect(result.current.state).toMatchObject({ src: `${STREAM_URL}#t=0.1` }));
		const renewed = `${STREAM_URL}&renewed=1`;
		const source: VideoSource = { kind: "file", url: renewed };
		jest.mocked(requests.getUrl).mockResolvedValue(fresh(source));

		act(() => result.current.onError(failure({ code: 2, currentTime: 3, paused: true })));

		await waitFor(() =>
			expect(result.current.state).toEqual({ status: "ready", src: `${renewed}#t=0.1`, autoPlay: false }),
		);
		expect(source.url).toBe(renewed);
	});
});

describe("a file the web editor stored", () => {
	test("its link that fails to load is asked for again, not given up like a blob read once", async () => {
		const { result, requests } = renderInEnv("web", { kind: "file", url: "blob:app/first" });
		await waitFor(() => expect(result.current.state).toMatchObject({ src: "blob:app/first#t=0.1" }));
		jest.mocked(requests.getUrl).mockResolvedValue(fresh({ kind: "file", url: "blob:app/second" }));

		act(() => result.current.onError(failure({ code: 2, currentSrc: "blob:app/first#t=0.1" })));

		await waitFor(() => expect(result.current.state).toMatchObject({ src: "blob:app/second#t=0.1" }));
	});
});

describe("a catalog video the player cannot load", () => {
	const UNPLAYABLE = 4;
	const fail = (onError: (event: SyntheticEvent<HTMLVideoElement>) => void, code: number, src = STREAM_URL) =>
		act(() => onError(failure({ code, currentSrc: src })));

	test("blames the format once the link answers, without asking for the video again", async () => {
		jest.mocked(videoLinkAnswers).mockResolvedValue(true);
		const { result, requests } = renderInEnv("tauri", { kind: "file", url: STREAM_URL });
		await waitFor(() => expect(result.current.state).toMatchObject({ status: "ready" }));

		fail(result.current.onError, UNPLAYABLE, `${STREAM_URL}#t=0.1`);

		expect(result.current.state).toEqual({ status: "checking", src: `${STREAM_URL}#t=0.1` });
		await waitFor(() => expect(result.current.state).toEqual({ status: "unsupported" }));
		expect(videoLinkAnswers).toHaveBeenCalledWith(`${STREAM_URL}#t=0.1`, expect.any(AbortSignal));
		expect(requests.getUrl).toHaveBeenCalledTimes(1);
	});

	test("a link the server refuses reads as unavailable, not as a format to convert", async () => {
		jest.mocked(videoLinkAnswers).mockResolvedValue(false);
		const { result } = renderInEnv("docportal", { kind: "file", url: STREAM_URL });
		await waitFor(() => expect(result.current.state).toMatchObject({ status: "ready" }));

		fail(result.current.onError, UNPLAYABLE);

		await waitFor(() => expect(result.current.state).toEqual({ status: "unavailable" }));
	});

	test("asks for a fresh link once when the one that failed to load was kept from before", async () => {
		jest.mocked(videoLinkAnswers).mockResolvedValue(true);
		jest.mocked(getExecutingEnvironment).mockReturnValue("docportal");
		const requests = mockRequests({ kind: "file", url: STREAM_URL }, true);
		const { result } = renderHook(() => useCatalogVideo("./clip.mp4", false));
		await waitFor(() => expect(result.current.state).toMatchObject({ status: "ready" }));
		jest.mocked(requests.getUrl).mockResolvedValue(fresh({ kind: "file", url: STREAM_URL }));

		fail(result.current.onError, UNPLAYABLE);
		await waitFor(() => expect(result.current.state).toMatchObject({ status: "ready" }));
		expect(requests.getUrl).toHaveBeenCalledTimes(2);
		expect(videoLinkAnswers).not.toHaveBeenCalled();

		fail(result.current.onError, UNPLAYABLE);
		await waitFor(() => expect(result.current.state).toEqual({ status: "unsupported" }));
		expect(requests.getUrl).toHaveBeenCalledTimes(2);
	});

	test("a video that breaks again right after a fresh link fails as a playback error, not as a format", async () => {
		const BROKEN = 3;
		const { result, requests } = renderInEnv("tauri", { kind: "file", url: STREAM_URL });
		await waitFor(() => expect(result.current.state).toMatchObject({ status: "ready" }));
		jest.mocked(requests.getUrl).mockResolvedValue(fresh({ kind: "file", url: STREAM_URL }));

		fail(result.current.onError, BROKEN);
		await waitFor(() => expect(requests.getUrl).toHaveBeenCalledTimes(2));
		await waitFor(() => expect(result.current.state).toMatchObject({ status: "ready" }));

		fail(result.current.onError, BROKEN);
		expect(result.current.state).toEqual({ status: "failed" });
	});

	test.each([
		["a format the player does not play", UNPLAYABLE, "unsupported"],
		["a broken file", 3, "failed"],
	] as const)("a file the page holds whole is not read again after %s", async (_, code, status) => {
		const { result, requests } = renderInEnv("web", { kind: "download" });
		await waitFor(() => expect(result.current.state).toMatchObject({ status: "idle" }));
		act(() => result.current.play());
		await waitFor(() => expect(result.current.state).toMatchObject({ status: "ready" }));

		fail(result.current.onError, code, "blob:video");

		expect(result.current.state).toEqual({ status });
		expect(requests.getUrl).toHaveBeenCalledTimes(1);
		expect(requests.download).toHaveBeenCalledTimes(1);
		expect(videoLinkAnswers).not.toHaveBeenCalled();
	});
});

describe("a catalog video whose link is renewed after a playback error", () => {
	const RENEWED = `${STREAM_URL}&renewed=1`;
	const metadataOf = (video: Partial<HTMLVideoElement>) =>
		({ currentTarget: video }) as SyntheticEvent<HTMLVideoElement>;

	test("goes on playing from where it stopped when it was playing", async () => {
		const { result, requests } = renderInEnv("tauri", { kind: "file", url: STREAM_URL });
		await waitFor(() => expect(result.current.state).toMatchObject({ status: "ready" }));
		jest.mocked(requests.getUrl).mockResolvedValue(fresh({ kind: "file", url: RENEWED }));

		act(() => result.current.onError(failure({ code: 2, currentTime: 3, paused: false })));

		await waitFor(() => expect(result.current.state).toEqual({ status: "ready", src: RENEWED, autoPlay: true }));
		const video = { currentTime: 0 };
		result.current.onLoadedMetadata(metadataOf(video));
		expect(video.currentTime).toBe(3);
	});

	test("stays on pause at the same place when it was paused", async () => {
		const { result, requests } = renderInEnv("tauri", { kind: "file", url: STREAM_URL });
		await waitFor(() => expect(result.current.state).toMatchObject({ status: "ready" }));
		jest.mocked(requests.getUrl).mockResolvedValue(fresh({ kind: "file", url: RENEWED }));

		act(() => result.current.onError(failure({ code: 2, currentTime: 3, paused: true })));

		await waitFor(() => expect(result.current.state).toMatchObject({ src: `${RENEWED}#t=0.1`, autoPlay: false }));
		const video = { currentTime: 0 };
		result.current.onLoadedMetadata(metadataOf(video));
		expect(video.currentTime).toBe(3);
	});

	test("waits for Play when a paused stream can now only be read whole", async () => {
		jest.mocked(waitForVideoStream).mockResolvedValue("ready");
		const { result, requests } = renderInEnv("web", ticketSource(STREAM_URL, 1, false));
		await waitFor(() => expect(result.current.state).toMatchObject({ status: "ready" }));
		const source: VideoSource = { kind: "download" };
		jest.mocked(requests.getUrl).mockResolvedValue(fresh(source));

		act(() => result.current.onError(failure({ code: 2, currentTime: 3, paused: true })));

		await waitFor(() => expect(result.current.state).toEqual({ status: "idle", source }));
		expect(requests.download).not.toHaveBeenCalled();
	});
});

describe("a catalog video the server cannot prepare", () => {
	test("a failed request reads as unavailable, not as an endless loader", async () => {
		jest.mocked(getExecutingEnvironment).mockReturnValue("docportal");
		const requests = mockRequests({ kind: "file", url: STREAM_URL });
		jest.mocked(requests.getUrl).mockRejectedValue(new Error("network"));
		const { result } = renderHook(() => useCatalogVideo("./clip.mp4", false));

		await waitFor(() => expect(result.current.state).toEqual({ status: "unavailable" }));
	});
});

describe("a streamed video whose object has to be prepared", () => {
	const STATUS_URL = `${STREAM_URL}/status`;

	describe("on a desktop whose host does not answer Range", () => {
		const source = ticketSource(STREAM_URL, 1, true);

		test("asks for neither the object nor its status before the play, then plays it once prepared", async () => {
			let prepared: (wait: "ready") => void;
			jest.mocked(waitForVideoStream).mockReturnValue(new Promise((resolve) => (prepared = resolve)));
			const { result, requests } = renderInEnv("tauri", source);

			await waitFor(() => expect(result.current.state).toEqual({ status: "idle", source }));
			expect(waitForVideoStream).not.toHaveBeenCalled();
			expect(requests.download).not.toHaveBeenCalled();

			act(() => result.current.play());

			expect(result.current.state).toEqual({
				status: "preparing-stream",
				url: STREAM_URL,
				statusUrl: STATUS_URL,
			});
			expect(waitForVideoStream).toHaveBeenCalledWith(STATUS_URL, expect.any(AbortSignal), expect.any(Function));

			await act(async () => prepared("ready"));

			expect(result.current.state).toEqual({ status: "ready", src: STREAM_URL, autoPlay: true });
			expect(requests.download).not.toHaveBeenCalled();
		});

		test("keeps preparing after the play when the link expires meanwhile", async () => {
			jest.mocked(waitForVideoStream).mockResolvedValueOnce("expired").mockResolvedValueOnce("ready");
			const { result, requests } = renderInEnv("tauri", source);
			await waitFor(() => expect(result.current.state).toMatchObject({ status: "idle" }));

			act(() => result.current.play());

			await waitFor(() =>
				expect(result.current.state).toEqual({ status: "ready", src: STREAM_URL, autoPlay: true }),
			);
			expect(requests.getUrl).toHaveBeenCalledTimes(2);
			expect(waitForVideoStream).toHaveBeenCalledTimes(2);
		});

		test("stops at a link that expires again right after it was renewed, instead of asking in a circle", async () => {
			jest.mocked(waitForVideoStream).mockResolvedValue("expired");
			const { result, requests } = renderInEnv("tauri", source);
			await waitFor(() => expect(result.current.state).toMatchObject({ status: "idle" }));

			act(() => result.current.play());

			await waitFor(() => expect(result.current.state).toEqual({ status: "unavailable" }));
			expect(requests.getUrl).toHaveBeenCalledTimes(2);
			expect(waitForVideoStream).toHaveBeenCalledTimes(2);
		});

		test("downloads the whole file after the play when the server cannot prepare it", async () => {
			jest.mocked(waitForVideoStream).mockResolvedValue("download");
			const { result, requests } = renderInEnv("tauri", source);
			await waitFor(() => expect(result.current.state).toMatchObject({ status: "idle" }));

			act(() => result.current.play());

			await waitFor(() =>
				expect(result.current.state).toEqual({ status: "ready", src: "blob:video", autoPlay: true }),
			);
			expect(requests.download).toHaveBeenCalledTimes(1);
		});
	});
});
