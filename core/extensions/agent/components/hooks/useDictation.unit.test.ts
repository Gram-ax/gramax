import { Transcriber } from "@ext/agent/mcp/utils/transcriber";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { AttachFiles } from "./useAttachFiles";
import { useDictation } from "./useDictation";

jest.mock("@app/resolveModule/env", () => ({
	...jest.requireActual("@app/resolveModule/env"),
	getExecutingEnvironment: () => "web",
}));

jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => ({
	useGetApiUrlCreator: () => jest.fn(),
}));

jest.mock("../store/AgentChatHealthcheckStore", () => ({
	useAgentChatHealthcheck: () => ({ status: "available" }),
}));

let mockChatOpen: boolean;

jest.mock("../store/AgentChatIsOpenStore", () => ({
	useAgentChatIsOpen: () => mockChatOpen,
}));

jest.mock("./useManagedAgentEndpoint", () => ({
	useManagedAgentEndpoint: () => ({ endpoint: { kind: "enterprise", audioUrl: "https://example.test/audio" } }),
}));

const mockGetUserMedia = jest.fn();
const mockCreateAnalyser = jest.fn();
const mockClose = jest.fn();
const mockIsTypeSupported = jest.fn();

beforeAll(() => {
	Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia: mockGetUserMedia } });
	Object.defineProperty(globalThis, "MediaRecorder", {
		configurable: true,
		value: { isTypeSupported: mockIsTypeSupported },
	});
	Object.defineProperty(globalThis, "AudioContext", {
		configurable: true,
		value: class {
			createAnalyser = mockCreateAnalyser;
			close = mockClose;
		},
	});
});

afterAll(() => {
	Reflect.deleteProperty(navigator, "mediaDevices");
	Reflect.deleteProperty(globalThis, "MediaRecorder");
	Reflect.deleteProperty(globalThis, "AudioContext");
});

beforeEach(() => {
	mockChatOpen = true;
	mockGetUserMedia.mockReset();
	mockIsTypeSupported.mockReturnValue(true);
	mockClose.mockReset().mockResolvedValue(undefined);
	mockCreateAnalyser.mockReset().mockImplementation(() => {
		throw new Error("audio initialization failed");
	});
});

afterEach(() => jest.restoreAllMocks());

const setup = async (acceptsFormat: boolean) => {
	jest.spyOn(Transcriber, "connect").mockResolvedValue({
		maxFileSize: 1024 * 1024,
		supportsFileFormat: () => acceptsFormat,
	} as unknown as Transcriber);
	const attachFiles = jest.fn();
	const hook = renderHook(() => useDictation({ attachFiles } as unknown as AttachFiles));
	await waitFor(() => expect(hook.result.current.transcriptionAvailable).toBe(true));
	return hook;
};

const mockStream = () => {
	const stop = jest.fn();
	return { stop, stream: { getTracks: () => [{ stop }] } };
};

it.each(["close", "unmount"])("requests microphone access once and releases the stream on %s", async (action) => {
	const { stream, stop } = mockStream();
	let grantAccess: () => void = () => {};
	mockGetUserMedia.mockReturnValue(
		new Promise((resolve) => {
			grantAccess = () => resolve(stream);
		}),
	);
	const { result, rerender, unmount } = await setup(true);
	const start = result.current.start;
	let pending: Promise<void>;
	act(() => {
		pending = start();
		void start();
	});
	expect(mockGetUserMedia).toHaveBeenCalledTimes(1);
	expect(result.current.state).toBe("starting");

	if (action === "unmount") {
		unmount();
	} else {
		mockChatOpen = false;
		rerender();
		expect(result.current.state).toBe("idle");
	}
	grantAccess();
	await pending;

	expect(stop).toHaveBeenCalledTimes(1);
	expect(mockCreateAnalyser).not.toHaveBeenCalled();
});

it("releases the stream and audio context when initialization fails", async () => {
	const { stream, stop } = mockStream();
	mockGetUserMedia.mockResolvedValue(stream);
	const { result } = await setup(true);

	await act(() => result.current.start());

	expect(stop).toHaveBeenCalledTimes(1);
	expect(mockClose).toHaveBeenCalledTimes(1);
	expect(result.current.state).toBe("idle");
	expect(result.current.error).toBeTruthy();
});

it("disables recording when the transcriber accepts no browser format", async () => {
	const { result } = await setup(false);

	expect(result.current.available).toBe(false);
	await act(() => result.current.start());

	expect(mockGetUserMedia).not.toHaveBeenCalled();
});
