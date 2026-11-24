import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import FetchService from "@core-ui/ApiServices/FetchService";
import { probeVideo } from "@ext/markdown/elements/video/edit/logic/media/videoMedia";
import type { VideoProbe } from "@ext/markdown/elements/video/edit/logic/media/videoPlan";
import { remuxVideoInWorker } from "@ext/markdown/elements/video/edit/logic/media/videoWorkerClient";
import {
	type ApprovedVideo,
	saveVideoFile,
	type VideoUploadTarget,
} from "@ext/markdown/elements/video/edit/logic/videoUpload";
import { takeAddedVideo } from "@ext/markdown/elements/video/logic/addedVideoFiles";
import { toast } from "@ui-kit/Toast";

jest.mock("@core-ui/ApiServices/FetchService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { fetch: jest.fn() },
}));
jest.mock("@ui-kit/Toast", () => ({ toast: jest.fn() }));
jest.mock("@ext/markdown/elements/video/edit/logic/media/videoMedia", () => ({ probeVideo: jest.fn() }));
jest.mock("@ext/markdown/elements/video/edit/logic/media/videoWorkerClient", () => ({ remuxVideoInWorker: jest.fn() }));
jest.mock("@ext/markdown/elements/video/edit/logic/videoUploadAlerts", () => ({
	alertNotVideoFormat: jest.fn().mockResolvedValue(false),
	alertVideoOverLimit: jest.fn().mockResolvedValue(false),
	askAboutVideoProblem: jest.fn(),
	alertVideoOutsideLfs: jest.fn().mockResolvedValue(false),
}));
jest.mock("@ext/markdown/elements/video/edit/logic/media/videoConversionSupport", () => ({
	probeConversionSupport: jest.fn(),
}));

type FetchResponse = Awaited<ReturnType<typeof FetchService.fetch>>;

const remuxToMp4 = jest.mocked(remuxVideoInWorker);

const setArticleResource = jest.fn((src: string) => `/api/article/resource/set?src=${src}`);

let articlePath: string;
let articles = 0;

const target = (overrides: Partial<VideoUploadTarget> = {}): VideoUploadTarget => ({
	apiUrlCreator: { setArticleResource, articlePath } as unknown as ApiUrlCreator,
	fileName: "article",
	hasGitSource: true,
	...overrides,
});

const videoFile = (name: string, type: string, size = 4) => {
	const file = new File([new Uint8Array(4)], name, { type });
	Object.defineProperty(file, "size", { value: size });
	file.arrayBuffer = jest.fn().mockResolvedValue(new ArrayBuffer(4));
	return file;
};

const probe = (overrides: Partial<VideoProbe> = {}): VideoProbe => ({
	container: "mp4",
	videoCodec: "avc",
	size: { width: 1280, height: 720 },
	decoderConfig: null,
	...overrides,
});

const approved = (file: File, extension: string, remux = false): ApprovedVideo => ({
	file,
	extension,
	size: { width: 1280, height: 720 },
	remux,
});

const answer = (body: { path: string; lfs: boolean }) =>
	jest
		.mocked(FetchService.fetch)
		.mockResolvedValue({ ok: true, json: () => Promise.resolve(body) } as unknown as FetchResponse);

beforeEach(() => {
	articlePath = `docs/article-${++articles}.md`;
	jest.mocked(probeVideo).mockResolvedValue(probe());
});
afterEach(() => jest.clearAllMocks());

const save = (video: ApprovedVideo, to = target(), signal = new AbortController().signal) =>
	saveVideoFile(video, to, signal);

describe("saveVideoFile", () => {
	test("persists embedded video through the host without writing to a catalog", async () => {
		const setResource = jest.fn().mockResolvedValue("resources/clip.mp4");
		const file = videoFile("clip.mp4", "video/mp4");
		const saved = await save(
			approved(file, "mp4"),
			target({ embeddedResources: { setResource, deleteResource: jest.fn() } }),
		);
		expect(saved).toEqual({ path: "resources/clip.mp4", lfs: false, size: { width: 1280, height: 720 } });
		expect(setResource).toHaveBeenCalledWith("article.mp4", Buffer.from(new ArrayBuffer(4)));
		expect(FetchService.fetch).not.toHaveBeenCalled();
	});
	test("a file that cannot be read is reported and resolves nothing", async () => {
		const file = videoFile("clip.mp4", "video/mp4");
		file.arrayBuffer = jest.fn().mockRejectedValue(new DOMException("gone", "NotReadableError"));

		expect(await save(approved(file, "mp4"), target())).toBeNull();
		expect(toast).toHaveBeenCalledWith(
			expect.any(String),
			expect.objectContaining({ size: "lg", description: "clip.mp4" }),
		);
		expect(FetchService.fetch).not.toHaveBeenCalled();
	});

	test.each([
		["whose streams do not go into an MP4", () => Promise.resolve(null)],
		["whose move into an MP4 fails", () => Promise.reject(new Error("muxer error"))],
	])("a file %s is saved as it is", async (_, remux) => {
		answer({ path: "./article.mkv", lfs: true });
		remuxToMp4.mockImplementation(remux);

		await save(approved(videoFile("clip.mkv", "video/x-matroska"), "mkv", true), target());

		expect(setArticleResource).toHaveBeenCalledWith("article.mkv", undefined, undefined);
	});

	test("a save cancelled while the file is read writes nothing and tells nothing", async () => {
		const upload = new AbortController();
		const file = videoFile("clip.mp4", "video/mp4");
		file.arrayBuffer = jest.fn(() => new Promise<ArrayBuffer>(() => undefined));

		const saving = save(approved(file, "mp4"), target(), upload.signal);
		upload.abort();

		expect(await saving).toBeNull();
		expect(FetchService.fetch).not.toHaveBeenCalled();
		expect(toast).not.toHaveBeenCalled();
	});

	test("a save cancelled while the file is moved into an MP4 writes nothing", async () => {
		const upload = new AbortController();
		remuxToMp4.mockImplementation(async () => {
			upload.abort();
			throw upload.signal.reason;
		});

		expect(
			await save(approved(videoFile("clip.mov", "video/quicktime"), "mov", true), target(), upload.signal),
		).toBeNull();
		expect(remuxToMp4).toHaveBeenCalledWith(expect.any(File), upload.signal);
		expect(FetchService.fetch).not.toHaveBeenCalled();
	});

	test("a file saved just as the save was cancelled is given back to be discarded, not kept for the player", async () => {
		const upload = new AbortController();
		jest.mocked(FetchService.fetch).mockImplementation(async () => {
			upload.abort();
			return {
				ok: true,
				json: () => Promise.resolve({ path: "./late.mp4", lfs: true }),
			} as unknown as FetchResponse;
		});

		expect(await save(approved(videoFile("clip.mp4", "video/mp4"), "mp4"), target(), upload.signal)).toMatchObject({
			path: "./late.mp4",
		});
		expect(takeAddedVideo({ articlePath }, "./late.mp4")).toBeNull();
	});
});
