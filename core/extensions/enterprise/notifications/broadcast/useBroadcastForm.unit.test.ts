import { randomUUID } from "node:crypto";
import type { SendBroadcastRequest, SendBroadcastResult } from "@ext/enterprise/notifications/broadcast/types";
import { useBroadcastForm } from "@ext/enterprise/notifications/broadcast/useBroadcastForm";
import { act, renderHook } from "@testing-library/react";

const mockClient = {
	availability: jest.fn(async () => ({ status: "allowed" as const, mainBranch: "master", commit: "commit" })),
	articles: jest.fn(async () => []),
	groups: jest.fn(async () => []),
	preview: jest.fn(),
	status: jest.fn().mockResolvedValue({ broadcast: null }),
	send: jest.fn(
		async (_request: SendBroadcastRequest): Promise<SendBroadcastResult | null> => ({ id: 1, recipients: 3450 }),
	),
};

jest.mock("@ext/enterprise/notifications/broadcast/BroadcastClient", () => ({
	// biome-ignore lint/style/useNamingConvention: jest module-factory flag
	__esModule: true,
	default: jest.fn(() => mockClient),
}));

jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => {
	const api = {};
	return {
		// biome-ignore lint/style/useNamingConvention: jest module-factory flag
		__esModule: true,
		useApiUrlCreator: () => api,
	};
});

const preview = (recipients: number) => ({
	recipients,
	withoutAccess: {},
	changed: [],
	unpublished: [],
});

describe("useBroadcastForm", () => {
	beforeAll(() => {
		globalThis.crypto.randomUUID = randomUUID;
	});
	beforeEach(() => jest.clearAllMocks());
	test("blocks an oversized draft before any submit request and sends at the exact limits", async () => {
		mockClient.preview.mockResolvedValue(preview(2));
		const { result } = renderHook(() => useBroadcastForm("cards", jest.fn()));
		await act(async () => {});
		const title = "x".repeat(300);
		const body = "y".repeat(5000);
		act(() => {
			result.current.set.groups([{ value: "support", name: "Support", kind: "group" }]);
			result.current.set.article({ refPath: "tariffs.md", title: "Тарифы" });
			result.current.set.title(`${title}x`);
			result.current.set.body(body);
		});
		mockClient.availability.mockClear();
		await act(() => result.current.submit());
		act(() => {
			result.current.set.title(title);
			result.current.set.body(`${body}y`);
		});
		await act(() => result.current.submit());
		expect(mockClient.availability).not.toHaveBeenCalled();
		expect(mockClient.preview).not.toHaveBeenCalled();
		expect(mockClient.send).not.toHaveBeenCalled();

		act(() => result.current.set.body(body));
		await act(() => result.current.submit());
		expect(mockClient.send).toHaveBeenCalledWith(expect.objectContaining({ title, body }));
	});

	test("rechecks the branch on submit after the form was opened on main", async () => {
		const { result } = renderHook(() => useBroadcastForm("cards", jest.fn()));
		await act(async () => {});
		act(() => {
			result.current.set.groups([{ value: "support", name: "Support", kind: "group" }]);
			result.current.set.article({ refPath: "tariffs.md", title: "Тарифы" });
			result.current.set.title("Новые тарифы");
		});
		mockClient.availability.mockResolvedValueOnce({ status: "wrong-branch", mainBranch: "master" } as never);
		await act(() => result.current.submit());
		expect(mockClient.send).not.toHaveBeenCalled();
		expect(mockClient.preview).not.toHaveBeenCalled();
	});

	test("sending asks GES for the selection being sent: a group picked last is confirmed by its own count", async () => {
		mockClient.preview.mockResolvedValue(preview(3450));
		const { result } = renderHook(() => useBroadcastForm("cards", jest.fn()));
		act(() => {
			result.current.set.groups([{ value: "contact-center", name: "Контактный центр", kind: "group" }]);
			result.current.set.article({ refPath: "tariffs.md", title: "Тарифы" });
			result.current.set.title("Новые тарифы");
		});

		await act(() => result.current.submit());

		expect(mockClient.preview).toHaveBeenLastCalledWith({
			catalogName: "cards",
			groups: ["contact-center"],
			articles: ["tariffs.md"],
		});
		expect(result.current.confirming).toBe(3450);
		expect(mockClient.send).not.toHaveBeenCalled();
	});

	test("losing access after selection blocks sending until the group is removed", async () => {
		mockClient.preview.mockResolvedValue({ ...preview(0), withoutAccess: { support: 1 } });
		const { result } = renderHook(() => useBroadcastForm("cards", jest.fn()));
		await act(async () => {});
		act(() => {
			result.current.set.groups([{ value: "support", name: "Support", kind: "group" }]);
			result.current.set.article({ refPath: "tariffs.md", title: "Tariffs" });
			result.current.set.title("Tariffs");
		});
		await act(() => result.current.submit());
		expect(result.current.issue?.message).toContain("Support");
		expect(mockClient.send).not.toHaveBeenCalled();
		act(() => {
			result.current.set.groups([]);
			result.current.set.users([{ value: "reader@example.com", name: "Reader", kind: "user" }]);
		});
		mockClient.preview.mockResolvedValue(preview(1));
		await act(() => result.current.submit());
		expect(result.current.issue).toBeNull();
		expect(mockClient.send).toHaveBeenCalledTimes(1);
	});

	test("names a direct recipient whose access was revoked after the fresh preview", async () => {
		mockClient.preview.mockResolvedValue(preview(1));
		mockClient.send.mockResolvedValueOnce({ accessDenied: { groups: [], users: ["b@example.com"] } });
		const onSent = jest.fn();
		const { result } = renderHook(() => useBroadcastForm("cards", onSent));
		await act(async () => {});
		act(() => {
			result.current.set.users([{ value: "b@example.com", name: "Boris", kind: "user" }]);
			result.current.set.article({ refPath: "guide/_index.md", title: "Guide" });
			result.current.set.title("Notice");
		});
		await act(() => result.current.submit());
		expect(result.current.issue?.message).toContain("Boris");
		expect(result.current.fields.title).toBe("Notice");
		expect(onSent).not.toHaveBeenCalled();
	});

	test("a lost response recovers the committed result and a double click sends only once", async () => {
		mockClient.preview.mockResolvedValue(preview(1));
		mockClient.send.mockResolvedValueOnce(null);
		mockClient.status.mockResolvedValueOnce({ broadcast: { id: 7, recipients: 1 } });
		const onSent = jest.fn();
		const { result } = renderHook(() => useBroadcastForm("cards", onSent));
		await act(async () => {});
		act(() => {
			result.current.set.users([{ value: "b@example.com", name: "Boris", kind: "user" }]);
			result.current.set.article({ refPath: "guide.md", title: "Guide" });
			result.current.set.title("Notice");
		});
		await act(async () => {
			await Promise.all([result.current.submit(), result.current.submit()]);
		});
		expect(mockClient.send).toHaveBeenCalledTimes(1);
		expect(mockClient.status).toHaveBeenCalledWith("cards", mockClient.send.mock.calls[0][0].operationId);
		expect(result.current.issue).toBeNull();
		expect(onSent).toHaveBeenCalledTimes(1);
	});

	test("a preview GES refused sends nothing", async () => {
		mockClient.preview.mockImplementation(async () => null);
		const { result } = renderHook(() => useBroadcastForm("cards", jest.fn()));
		act(() => {
			result.current.set.groups([{ value: "support", name: "Support", kind: "group" }]);
			result.current.set.article({ refPath: "tariffs.md", title: "Тарифы" });
			result.current.set.title("Новые тарифы");
		});

		await act(() => result.current.submit());

		expect(result.current.confirming).toBeNull();
		expect(mockClient.send).not.toHaveBeenCalled();
	});

	test("confirmation sends exactly the draft whose recipients were counted", async () => {
		let finish: (value: ReturnType<typeof preview>) => void;
		mockClient.preview.mockImplementation(
			() =>
				new Promise((resolve) => {
					finish = resolve;
				}),
		);
		const { result } = renderHook(() => useBroadcastForm("cards", jest.fn()));
		await act(async () => {});
		act(() => {
			result.current.set.groups([{ value: "first", name: "First", kind: "group" }]);
			result.current.set.article({ refPath: "tariffs.md", title: "Тарифы" });
			result.current.set.title("Новые тарифы");
		});
		let submitted: Promise<void>;
		await act(async () => {
			submitted = result.current.submit();
		});
		act(() => result.current.set.groups([{ value: "second", name: "Second", kind: "group" }]));
		await act(async () => {
			finish(preview(501));
			await submitted;
		});
		expect(result.current.confirming).toBe(501);
		await act(async () => {
			await result.current.confirmSend();
		});
		expect(mockClient.send).toHaveBeenCalledWith(
			expect.objectContaining({ groups: ["first"], confirmedRecipients: 501 }),
		);
	});

	test("a republished selection requires fresh consent after a confirmed audience", async () => {
		mockClient.preview.mockResolvedValue({ ...preview(501), publicationSnapshot: "first" });
		mockClient.send
			.mockResolvedValueOnce({ publicationChanged: true, recipients: 501, publicationSnapshot: "updated" })
			.mockResolvedValueOnce({ id: 1, recipients: 501 });
		const onSent = jest.fn();
		const { result } = renderHook(() => useBroadcastForm("cards", onSent));
		await act(async () => {});
		act(() => {
			result.current.set.groups([{ value: "first", name: "First", kind: "group" }]);
			result.current.set.article({ refPath: "tariffs.md", title: "Tariffs" });
			result.current.set.title("Tariffs");
		});
		await act(() => result.current.submit());
		await act(async () => {
			await result.current.confirmSend();
		});
		expect(result.current.publicationWarning).toBe("republished");
		expect(onSent).not.toHaveBeenCalled();
		await act(() => result.current.sendPublished());
		const [first, retry] = mockClient.send.mock.calls.map(([request]) => request);
		expect(first).toMatchObject({ confirmedRecipients: 501, publicationSnapshot: "first" });
		expect(retry).toEqual({ ...first, publicationSnapshot: "updated" });
		expect(onSent).toHaveBeenCalledTimes(1);
	});

	test("asks for the actual audience again when it grows between preview, send and confirmation", async () => {
		mockClient.preview.mockResolvedValue(preview(2));
		mockClient.send
			.mockResolvedValueOnce({ confirmationRequired: true, recipients: 502 })
			.mockResolvedValueOnce({ confirmationRequired: true, recipients: 503 })
			.mockResolvedValueOnce({ id: 7, recipients: 503 });
		const onSent = jest.fn();
		const { result } = renderHook(() => useBroadcastForm("cards", onSent));
		await act(async () => {});
		act(() => {
			result.current.set.groups([{ value: "support", name: "Support", kind: "group" }]);
			result.current.set.article({ refPath: "tariffs.md", title: "Тарифы" });
			result.current.set.title("Новые тарифы");
		});
		await act(() => result.current.submit());
		expect(result.current.confirming).toBe(502);
		await act(async () => {
			await result.current.confirmSend();
		});
		expect(result.current.confirming).toBe(503);
		expect(onSent).not.toHaveBeenCalled();
		await act(async () => {
			await result.current.confirmSend();
		});
		expect(result.current.confirming).toBeNull();
		expect(onSent).toHaveBeenCalledTimes(1);
		const sent = mockClient.send.mock.calls.map(([request]) => request);
		expect(new Set(sent.map(({ operationId }) => operationId)).size).toBe(1);
		expect(sent.map(({ confirmedRecipients }) => confirmedRecipients)).toEqual([undefined, 502, 503]);
	});

	test("a retry uses the same operation ID and an edited or newly sent draft gets a new ID", async () => {
		mockClient.preview.mockResolvedValue(preview(2));
		mockClient.send.mockResolvedValueOnce(null);
		const { result } = renderHook(() => useBroadcastForm("cards", jest.fn()));
		await act(async () => {});
		act(() => {
			result.current.set.groups([{ value: "support", name: "Support", kind: "group" }]);
			result.current.set.article({ refPath: "tariffs.md", title: "Тарифы" });
			result.current.set.title("Новые тарифы");
		});
		await act(() => result.current.submit());
		await act(() => result.current.submit());
		await act(() => result.current.submit());
		mockClient.send.mockResolvedValueOnce(null);
		await act(() => result.current.submit());
		act(() => result.current.set.title("Поправка"));
		await act(() => result.current.submit());
		const ids = jest.mocked(mockClient.send).mock.calls.map(([request]) => request.operationId);
		expect(ids[0]).toEqual(expect.any(String));
		expect(ids[1]).toBe(ids[0]);
		expect(new Set(ids.slice(1)).size).toBe(4);
	});
});

describe("recipient preview loading", () => {
	beforeEach(() => {
		jest.useFakeTimers();
		jest.clearAllMocks();
		mockClient.preview.mockReset();
	});
	afterEach(() => jest.useRealTimers());

	test("the recipient count stays pending through debounce and the request, including a zero result", async () => {
		let finish: (value: ReturnType<typeof preview>) => void;
		mockClient.preview.mockReturnValue(
			new Promise((resolve) => {
				finish = resolve;
			}),
		);
		const { result } = renderHook(() => useBroadcastForm("cards", jest.fn()));
		await act(async () => {});
		expect(result.current.previewLoading).toBe(false);
		act(() => result.current.set.article({ refPath: "tariffs.md", title: "Тарифы" }));
		expect(result.current.previewLoading).toBe(true);
		await act(() => jest.advanceTimersByTimeAsync(299));
		expect(mockClient.preview).not.toHaveBeenCalled();
		await act(() => jest.advanceTimersByTimeAsync(1));
		expect(mockClient.preview).toHaveBeenCalledTimes(1);
		expect(result.current.previewLoading).toBe(true);
		await act(async () => finish(preview(0)));
		expect(result.current.previewLoading).toBe(false);
		expect(result.current.preview?.recipients).toBe(0);
	});

	test("a changed selection hides the previous count and ignores its late response", async () => {
		let finishFirst: (value: ReturnType<typeof preview>) => void;
		mockClient.preview.mockReturnValueOnce(
			new Promise((resolve) => {
				finishFirst = resolve;
			}),
		);
		mockClient.preview.mockResolvedValueOnce(preview(7));
		const { result } = renderHook(() => useBroadcastForm("cards", jest.fn()));
		await act(async () => {});
		act(() => result.current.set.groups([{ value: "first", name: "First", kind: "group" }]));
		await act(() => jest.advanceTimersByTimeAsync(300));
		act(() => result.current.set.groups([{ value: "second", name: "Second", kind: "group" }]));
		expect(result.current.preview).toBeNull();
		expect(result.current.previewLoading).toBe(true);
		await act(async () => finishFirst(preview(3)));
		expect(result.current.preview).toBeNull();
		await act(() => jest.advanceTimersByTimeAsync(300));
		expect(result.current.preview?.recipients).toBe(7);
		expect(result.current.previewLoading).toBe(false);
		expect(mockClient.preview).toHaveBeenCalledTimes(2);
		act(() => result.current.set.groups([]));
		expect(result.current.preview).toBeNull();
		expect(result.current.previewLoading).toBe(false);
	});

	test("a failed preview leaves the loading state without inventing a zero count", async () => {
		mockClient.preview.mockResolvedValue(null);
		const { result } = renderHook(() => useBroadcastForm("cards", jest.fn()));
		await act(async () => {});
		act(() => result.current.set.groups([{ value: "first", name: "First", kind: "group" }]));
		await act(() => jest.advanceTimersByTimeAsync(300));
		expect(result.current.previewLoading).toBe(false);
		expect(result.current.preview).toBeNull();
	});
});
