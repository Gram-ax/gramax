import { act, renderHook } from "@testing-library/react";
import useChatStore from "../store/ChatStore";
import { fetchStoredAttachment } from "../utils/fetchStoredAttachment";
import { useVoicePlayback } from "./useVoicePlayback";

jest.mock("../utils/fetchStoredAttachment");

let insideClick = false;
const mockFetch = jest.mocked(fetchStoredAttachment);
const mockCreateObjectURL = jest.fn();
const mockRevokeObjectURL = jest.fn();

class FakeAudio {
	static instances: FakeAudio[] = [];

	paused = true;
	currentTime = 0;
	onplaying: (() => void) | null = null;
	onpause: (() => void) | null = null;
	onended: (() => void) | null = null;
	private _activated = false;

	constructor(public src: string) {
		FakeAudio.instances.push(this);
	}

	play = jest.fn(async () => {
		if (insideClick) this._activated = true;
		if (!this._activated) throw new DOMException("User gesture required", "NotAllowedError");
		this.paused = false;
		this.onplaying?.();
	});

	pause() {
		if (this.paused) return;
		this.paused = true;
		this.onpause?.();
	}

	removeAttribute() {
		this.src = "";
	}

	load() {}
}

const voice = (storagePath: string) => ({ storagePath, mime: "audio/webm" });

const clickPlay = (toggle: () => Promise<void>) => {
	let request: Promise<void>;
	act(() => {
		insideClick = true;
		try {
			request = toggle();
		} finally {
			insideClick = false;
		}
	});
	return request;
};

describe("useVoicePlayback", () => {
	const originalAudio = globalThis.Audio;
	const originalCreateObjectURL = URL.createObjectURL;
	const originalRevokeObjectURL = URL.revokeObjectURL;

	beforeAll(() => {
		globalThis.Audio = FakeAudio as unknown as typeof Audio;
		URL.createObjectURL = mockCreateObjectURL;
		URL.revokeObjectURL = mockRevokeObjectURL;
	});

	afterAll(() => {
		globalThis.Audio = originalAudio;
		URL.createObjectURL = originalCreateObjectURL;
		URL.revokeObjectURL = originalRevokeObjectURL;
	});

	beforeEach(() => {
		useChatStore.setState({ activeSessionId: "s1" });
		FakeAudio.instances = [];
		mockFetch.mockReset().mockResolvedValue(new Blob());
		mockCreateObjectURL.mockReset().mockReturnValue("blob:voice");
		mockRevokeObjectURL.mockClear();
	});

	it("starts the media element within the first click and reuses it after loading", async () => {
		const { result } = renderHook(() => useVoicePlayback(voice("first")));
		expect(FakeAudio.instances).toHaveLength(0);
		expect(mockFetch).not.toHaveBeenCalled();

		const request = clickPlay(result.current.toggle);
		const [audio] = FakeAudio.instances;
		expect(audio.play).toHaveBeenCalledTimes(1);
		expect(result.current.loading).toBe(true);
		expect(result.current.playing).toBe(false);
		expect(mockFetch).toHaveBeenCalledTimes(1);

		await act(() => request);

		expect(FakeAudio.instances).toEqual([audio]);
		expect(audio.src).toBe("blob:voice");
		expect(audio.play).toHaveBeenCalledTimes(2);
		expect(result.current.playing).toBe(true);
	});

	it("ignores a previous request that finishes downloading after another voice message starts", async () => {
		let resolveFirst: (blob: Blob) => void;
		mockFetch.mockReturnValueOnce(
			new Promise((resolve) => {
				resolveFirst = resolve;
			}),
		);
		const first = renderHook(() => useVoicePlayback(voice("first")));
		const second = renderHook(() => useVoicePlayback(voice("second")));

		const firstRequest = clickPlay(first.result.current.toggle);
		await act(() => clickPlay(second.result.current.toggle));
		expect(mockFetch.mock.calls[0][3]?.aborted).toBe(true);
		expect(first.result.current.loading).toBe(false);
		await act(async () => {
			resolveFirst(new Blob());
			await firstRequest;
		});

		const [firstAudio] = FakeAudio.instances;
		expect(firstAudio.play).toHaveBeenCalledTimes(1);
		expect(first.result.current.playing).toBe(false);
		expect(first.result.current.loading).toBe(false);
		expect(second.result.current.playing).toBe(true);
		expect(mockCreateObjectURL).toHaveBeenCalledTimes(1);
	});

	it("can play the first voice message again before its cancelled download settles", async () => {
		let resolveFirst: (blob: Blob) => void;
		let resolveRetry: (blob: Blob) => void;
		mockFetch
			.mockReturnValueOnce(
				new Promise((resolve) => {
					resolveFirst = resolve;
				}),
			)
			.mockResolvedValueOnce(new Blob())
			.mockReturnValueOnce(
				new Promise((resolve) => {
					resolveRetry = resolve;
				}),
			);
		const first = renderHook(() => useVoicePlayback(voice("first")));
		const second = renderHook(() => useVoicePlayback(voice("second")));

		const firstRequest = clickPlay(first.result.current.toggle);
		await act(() => clickPlay(second.result.current.toggle));
		expect(first.result.current.loading).toBe(false);

		const retry = clickPlay(first.result.current.toggle);
		expect(mockFetch.mock.calls[2][3]?.aborted).toBe(false);
		await act(async () => {
			resolveFirst(new Blob());
			await firstRequest;
		});
		expect(first.result.current.loading).toBe(true);
		expect(first.result.current.ready).toBe(false);
		expect(first.result.current.failed).toBe(false);

		await act(async () => {
			resolveRetry(new Blob());
			await retry;
		});
		expect(first.result.current.playing).toBe(true);
		expect(second.result.current.playing).toBe(false);
		expect(mockCreateObjectURL).toHaveBeenCalledTimes(2);
	});

	it("pauses the playing voice message when another one is requested", async () => {
		const first = renderHook(() => useVoicePlayback(voice("first")));
		const second = renderHook(() => useVoicePlayback(voice("second")));

		await act(() => clickPlay(first.result.current.toggle));
		await act(() => clickPlay(second.result.current.toggle));

		expect(first.result.current.playing).toBe(false);
		expect(second.result.current.playing).toBe(true);
	});

	it("moves the playback position on seek and releases the loaded recording on unmount", async () => {
		const { result, unmount } = renderHook(() => useVoicePlayback(voice("first")));
		await act(() => clickPlay(result.current.toggle));

		act(() => result.current.seek(12));
		expect(result.current.currentTime).toBe(12);
		unmount();

		expect(mockRevokeObjectURL).toHaveBeenCalledWith("blob:voice");
	});
});
