import { act, renderHook } from "@testing-library/react";
import { useArticleDiscussion } from "./useArticleDiscussion";

const mockReload = jest.fn();
const mockSend = jest.fn();
const mockToast = jest.fn();
let mockState: unknown;

jest.mock("@ui-kit/Toast", () => ({ toast: (...args: unknown[]) => mockToast(...args) }));
jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string) => key,
}));
// A real `call` is a callback over `opts`: a new `opts` object on every render gives a new `call` on every render.
const mockCalls = new WeakMap<object, (...args: unknown[]) => unknown>();
jest.mock("@core-ui/hooks/useApi", () => ({
	BACKGROUND_READ: { background: true },
	useApi: () => ({ data: mockState, call: mockReload }),
	useDeferApi: ({ opts }: { opts: object }) => {
		if (!mockCalls.has(opts)) mockCalls.set(opts, (...args: unknown[]) => mockSend(...args));
		return { call: mockCalls.get(opts) };
	},
}));

const doc = [{ type: "paragraph" }];
const urlOf = (callIndex = 0) => {
	const creator = {
		addArticleComment: () => "add",
		editArticleComment: () => "edit",
		deleteArticleComment: () => "delete",
	};
	return mockSend.mock.calls[callIndex][0].url(creator);
};

beforeEach(() => {
	jest.clearAllMocks();
	mockState = { kind: "ready", me: { name: "Maria", authorKey: "abcd1234" }, threads: [] };
	mockSend.mockResolvedValue({ success: true });
});

describe("useArticleDiscussion", () => {
	test("orders the threads it was given, newest first", () => {
		const thread = (id: string, createdAt: string) => ({ comment: { id, createdAt }, replies: [] });
		mockState = {
			kind: "ready",
			threads: [thread("1", "2026-10-26T10:00:00Z"), thread("2", "2026-10-26T12:00:00Z")],
		};

		const { result } = renderHook(() => useArticleDiscussion());

		expect(result.current.threads.map((item) => item.comment.id)).toEqual(["2", "1"]);
	});

	test("has no threads for a guest or while nothing has come yet", () => {
		mockState = { kind: "guest" };
		expect(renderHook(() => useArticleDiscussion()).result.current.threads).toEqual([]);

		mockState = undefined;
		expect(renderHook(() => useArticleDiscussion()).result.current.threads).toEqual([]);
	});

	test("sends a new comment with its parent and the message it answers, then reads the list again", async () => {
		const { result } = renderHook(() => useArticleDiscussion());

		let saved: boolean;
		await act(async () => {
			saved = await result.current.add({ content: doc, parentId: "7", replyTo: "9" });
		});

		expect(saved).toBe(true);
		expect(urlOf()).toBe("add");
		expect(mockSend.mock.calls[0][0].opts).toEqual({
			parse: "json",
			body: { content: doc, parentId: "7", replyTo: "9" },
		});
		expect(mockReload).toHaveBeenCalledTimes(1);
		expect(mockToast).not.toHaveBeenCalled();
	});

	test("edits and deletes by id", async () => {
		const { result } = renderHook(() => useArticleDiscussion());

		await act(async () => {
			await result.current.edit("5", doc);
			await result.current.remove("6");
		});

		expect([urlOf(0), urlOf(1)]).toEqual(["edit", "delete"]);
		expect(mockSend.mock.calls[0][0].opts.body).toEqual({ id: "5", content: doc });
		expect(mockSend.mock.calls[1][0].opts.body).toEqual({ id: "6" });
	});

	test.each([[{ success: false }, "quiz.footer.error-title", 1]])(
		"says so when the answer is %j, and reads the list again only if it may have changed",
		async (answer, message, reads) => {
			mockSend.mockResolvedValue(answer);
			const { result } = renderHook(() => useArticleDiscussion());

			let saved: boolean;
			await act(async () => {
				saved = await result.current.add({ content: doc });
			});

			expect(saved).toBe(false);
			expect(mockToast).toHaveBeenCalledWith(message, expect.objectContaining({ status: "error" }));
			expect(mockReload).toHaveBeenCalledTimes(reads);
		},
	);

	test("keeps the same functions between renders, so the messages are not drawn again for nothing", () => {
		const { result, rerender } = renderHook(() => useArticleDiscussion());
		const first = result.current;

		rerender();

		expect([result.current.add, result.current.edit, result.current.remove]).toEqual([
			first.add,
			first.edit,
			first.remove,
		]);
		expect(result.current.add).toBe(first.add);
	});

	test("a second press while a write is saving sends nothing and shows no error", async () => {
		let release: (answer: { success: boolean }) => void;
		mockSend.mockReturnValueOnce(new Promise((resolve) => (release = resolve)));
		const { result } = renderHook(() => useArticleDiscussion());

		await act(async () => {
			const first = result.current.add({ content: doc });
			expect(await result.current.add({ content: doc })).toBe(false);
			release({ success: true });
			expect(await first).toBe(true);
		});

		expect(mockSend).toHaveBeenCalledTimes(1);
		expect(mockToast).not.toHaveBeenCalled();
	});

	test("treats a request that did not come back as failed", async () => {
		mockSend.mockResolvedValue(undefined);
		const { result } = renderHook(() => useArticleDiscussion());

		await act(async () => {
			expect(await result.current.add({ content: doc })).toBe(false);
		});

		expect(mockToast).toHaveBeenCalledWith("quiz.footer.error-title", expect.anything());
	});

	test("marks every discussion it is given processed, one request each, then reads the list once", async () => {
		mockSend.mockResolvedValueOnce({ success: true }).mockResolvedValueOnce({ success: false });
		const { result } = renderHook(() => useArticleDiscussion());

		let saved: boolean;
		await act(async () => {
			saved = await result.current.markAllProcessed(["1", "4"]);
		});

		expect(saved).toBe(false);
		expect(mockSend.mock.calls.map(([call]) => call.opts.body)).toEqual([
			{ id: "1", processed: true },
			{ id: "4", processed: true },
		]);
		expect(mockReload).toHaveBeenCalledTimes(1);
		expect(mockToast).toHaveBeenCalledTimes(1);
	});
});
