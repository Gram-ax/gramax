import { act, renderHook, waitFor } from "@testing-library/react";
import { AgentFileErrorType } from "../utils/agentErrorMessages";
import { useAttachFiles } from "./useAttachFiles";

const mockFetch = jest.fn();
let mockActiveSessionId = "s1";

jest.mock("@core-ui/ApiServices/FetchService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: { fetch: (...args: unknown[]) => mockFetch(...args) },
}));
jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => {
	const creator = {
		getAgentSessionUploadAttachmentUrl: (_sid: string, name: string) => name,
		getAgentSessionDeleteAttachmentUrl: (sid: string, storagePath: string) => `delete:${sid}/${storagePath}`,
	};
	const getCreator = () => creator;
	return { useApiUrlCreator: getCreator, useGetApiUrlCreator: () => getCreator };
});
jest.mock("@ext/agent/components/store/ChatStore", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: { getState: () => ({ activeSessionId: mockActiveSessionId }) },
}));
jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: (key: string) => key,
}));

const file = (name: string) =>
	Object.assign(new File(["x"], name, { type: "image/png" }), {
		arrayBuffer: async () => new Uint8Array([1]).buffer,
	});

const saved = { originalFilename: "ok.png", storagePath: "sessions/s1/files/ok.png", size: 1, mime: "image/png" };

describe("useAttachFiles", () => {
	beforeEach(() => {
		mockFetch.mockReset();
		mockActiveSessionId = "s1";
	});

	it("keeps the uploaded files and reports the failure when one upload throws", async () => {
		mockFetch.mockImplementation(async (url: string) => {
			if (url === "broken.png") throw new Error("network");
			return { ok: true, json: async () => saved };
		});
		const onAttachmentsChange = jest.fn();
		const { result } = renderHook(() => useAttachFiles([], onAttachmentsChange));

		act(() => {
			void result.current.attachFiles([file("broken.png"), file("ok.png")]);
		});

		await waitFor(() => expect(result.current.isAttaching()).toBe(false));
		expect(onAttachmentsChange).toHaveBeenCalledTimes(1);
		expect(onAttachmentsChange.mock.calls[0][0]([])).toEqual([saved]);
		expect(result.current.fileError).toBe(AgentFileErrorType.UploadFailed);
	});

	it("deletes the uploaded files when the session changed while they were uploading", async () => {
		mockFetch.mockImplementation(async (url: string) => {
			if (url === "ok.png") mockActiveSessionId = "s2";
			return { ok: true, json: async () => saved };
		});
		const onAttachmentsChange = jest.fn();
		const { result } = renderHook(() => useAttachFiles([], onAttachmentsChange));

		act(() => {
			void result.current.attachFiles([file("ok.png")]);
		});

		await waitFor(() => expect(result.current.isAttaching()).toBe(false));
		expect(onAttachmentsChange).not.toHaveBeenCalled();
		expect(mockFetch).toHaveBeenCalledWith("delete:s1/sessions/s1/files/ok.png");
	});

	it("marks a recorded voice message on upload", async () => {
		mockFetch.mockResolvedValue({ ok: true, json: async () => saved });
		const onAttachmentsChange = jest.fn();
		const { result } = renderHook(() => useAttachFiles([], onAttachmentsChange));
		const voice = { transcript: null, transcriptInMessage: false, peaks: [1], duration: 3 };

		await act(async () => {
			await result.current.attachFiles([file("ok.png")], voice);
		});

		expect(onAttachmentsChange.mock.calls[0][0]([])).toEqual([{ ...saved, voice }]);
	});

	it("puts a removed attachment back at its place", () => {
		const onAttachmentsChange = jest.fn();
		const { result } = renderHook(() => useAttachFiles([], onAttachmentsChange));
		const first = { ...saved, storagePath: "sessions/s1/files/first.png" };
		const last = { ...saved, storagePath: "sessions/s1/files/last.png" };

		act(() => result.current.restoreAttachment(saved, 1));

		expect(onAttachmentsChange.mock.calls[0][0]([first, last])).toEqual([first, saved, last]);
	});

	it("drops an attachment from the draft without deleting its file", () => {
		const onAttachmentsChange = jest.fn();
		const { result } = renderHook(() => useAttachFiles([], onAttachmentsChange));

		act(() => result.current.dropAttachment(saved));

		expect(onAttachmentsChange.mock.calls[0][0]([saved])).toEqual([]);
		expect(mockFetch).not.toHaveBeenCalled();
	});
});
