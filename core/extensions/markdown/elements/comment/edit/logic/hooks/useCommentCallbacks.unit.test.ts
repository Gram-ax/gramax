import type { CommentBlock } from "@core-ui/CommentBlock";
import { getEditorStore } from "@core-ui/stores/EditorStore";
import { addComment, deleteComment } from "@ext/markdown/elements/comment/edit/logic/stores/CommentsStore";
import { addReviewItem, deleteReviewItem } from "@ext/review/logic/store/ReviewStore";
import { act, renderHook } from "@testing-library/react";
import { useFloatingPanelStore } from "@ui-kit/FloatingPanel";
import useCommentCallbacks from "./useCommentCallbacks";

const mockFetch = jest.fn();

jest.mock("@core-ui/ApiServices/FetchService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: { fetch: (...args: unknown[]) => mockFetch(...args) },
}));
jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => {
	const creator = { getComment: jest.fn(), updateComment: jest.fn(), deleteComment: jest.fn() };
	const getCreator = () => creator;
	return { useApiUrlCreator: getCreator, useGetApiUrlCreator: () => getCreator };
});
jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: { value: { user: { info: { mail: "user@example.com", name: "User" } } } },
}));
jest.mock("@core-ui/stores/EditorStore", () => ({ getEditorStore: jest.fn() }));
jest.mock("@ext/markdown/elements/comment/edit/logic/stores/CommentsStore", () => ({
	addComment: jest.fn(),
	deleteComment: jest.fn(),
}));
jest.mock("@ext/review/logic/store/ReviewStore", () => ({
	addReviewItem: jest.fn(),
	deleteReviewItem: jest.fn(),
}));

describe("useCommentCallbacks", () => {
	beforeEach(() => {
		jest.clearAllMocks();
	});

	it("restores an undone comment locally without waiting for persistence", () => {
		const setIsOpen = jest.spyOn(useFloatingPanelStore.getState(), "setIsOpen");
		const comment = {
			comment: {
				content: [],
				dateTime: "2026-08-28T00:00:00.000Z",
				user: { mail: "author@example.com", name: "Author" },
			},
		} satisfies CommentBlock;
		const comments = new Map<string, CommentBlock>();
		const deleted = new Map([["comment-id", comment]]);
		(getEditorStore as jest.Mock).mockReturnValue({
			editor: { isDestroyed: false, storage: { comment: { comments, deleted } } },
		});
		mockFetch.mockReturnValue(new Promise(() => {}));

		const articlePropsRef = {
			current: { pathname: "/article", title: "Article", ref: { path: "article.md" } },
		} as never;
		const { result } = renderHook(() => useCommentCallbacks(articlePropsRef));

		act(() => {
			void result.current.onMarkAdded("comment-id");
		});

		expect(comments.get("comment-id")).toBe(comment);
		expect(deleted.has("comment-id")).toBe(false);
		expect(setIsOpen).not.toHaveBeenCalled();
		expect(addComment).toHaveBeenCalledWith("/article", comment.comment.user, "comment-id", "Article");
		expect(addReviewItem).toHaveBeenCalledWith(
			expect.objectContaining({ id: "comment-id", commentBlock: comment }),
		);
	});

	it("persists undo after the pending deletion completes", async () => {
		let finishDelete: (response: { ok: boolean }) => void;
		const deleteResponse = new Promise<{ ok: boolean }>((resolve) => {
			finishDelete = resolve;
		});
		mockFetch.mockReturnValueOnce(deleteResponse).mockResolvedValueOnce({ ok: true });

		const comment = {
			comment: {
				content: [],
				dateTime: "2026-09-15T00:00:00.000Z",
				user: { mail: "author@example.com", name: "Author" },
			},
			answers: [],
		} satisfies CommentBlock;
		const comments = new Map([["comment-id", comment]]);
		const deleted = new Map<string, CommentBlock>();
		(getEditorStore as jest.Mock).mockReturnValue({
			editor: { isDestroyed: false, storage: { comment: { comments, deleted } } },
		});

		const articlePropsRef = {
			current: { pathname: "/article", title: "Article", ref: { path: "article.md" } },
		} as never;
		const { result } = renderHook(() => useCommentCallbacks(articlePropsRef));

		let deleting: Promise<void>;
		let restoring: Promise<void>;
		act(() => {
			deleting = result.current.onMarkDeleted("comment-id", []);
			restoring = result.current.onMarkAdded("comment-id");
		});

		expect(mockFetch).toHaveBeenCalledTimes(1);

		await act(async () => {
			finishDelete({ ok: true });
			await Promise.all([deleting, restoring]);
		});

		expect(mockFetch).toHaveBeenCalledTimes(2);
		expect(comments.get("comment-id")).toBe(comment);
		expect(deleted.has("comment-id")).toBe(false);
	});

	it("removes restored review state when persistence fails", async () => {
		mockFetch.mockResolvedValue({ ok: false });
		const comment = {
			comment: {
				content: [],
				dateTime: "2026-09-15T00:00:00.000Z",
				user: { mail: "author@example.com", name: "Author" },
			},
			answers: [],
		} satisfies CommentBlock;
		const comments = new Map<string, CommentBlock>();
		const deleted = new Map([["comment-id", comment]]);
		(getEditorStore as jest.Mock).mockReturnValue({
			editor: { isDestroyed: false, storage: { comment: { comments, deleted } } },
		});

		const articlePropsRef = {
			current: { pathname: "/article", title: "Article", ref: { path: "article.md" } },
		} as never;
		const { result } = renderHook(() => useCommentCallbacks(articlePropsRef));

		await act(async () => {
			await result.current.onMarkAdded("comment-id");
		});

		expect(deleteComment).toHaveBeenCalledWith("/article", comment.comment.user, "comment-id");
		expect(deleteReviewItem).toHaveBeenCalledWith("comment-id");
	});

	it("does not remove restored review state when deletion completes after undo", async () => {
		let finishDelete: (response: { ok: boolean }) => void;
		const deleteResponse = new Promise<{ ok: boolean }>((resolve) => {
			finishDelete = resolve;
		});
		mockFetch.mockReturnValueOnce(deleteResponse).mockResolvedValueOnce({ ok: true });
		const comment = {
			comment: {
				content: [],
				dateTime: "2026-09-15T00:00:00.000Z",
				user: { mail: "author@example.com", name: "Author" },
			},
			answers: [],
		} satisfies CommentBlock;
		const comments = new Map([["comment-id", comment]]);
		const deleted = new Map<string, CommentBlock>();
		(getEditorStore as jest.Mock).mockReturnValue({
			editor: { isDestroyed: false, storage: { comment: { comments, deleted } } },
		});

		const articlePropsRef = {
			current: { pathname: "/article", title: "Article", ref: { path: "article.md" } },
		} as never;
		const { result } = renderHook(() => useCommentCallbacks(articlePropsRef));

		let deleting: Promise<void>;
		let restoring: Promise<void>;
		act(() => {
			deleting = result.current.onMarkDeleted("comment-id", []);
			restoring = result.current.onMarkAdded("comment-id");
		});

		expect(deleteComment).not.toHaveBeenCalled();
		expect(deleteReviewItem).not.toHaveBeenCalled();

		await act(async () => {
			finishDelete({ ok: true });
			await Promise.all([deleting, restoring]);
		});

		expect(deleteComment).not.toHaveBeenCalled();
		expect(deleteReviewItem).not.toHaveBeenCalled();
	});

	it("keeps local review state when deletion fails", async () => {
		mockFetch.mockResolvedValue({ ok: false });
		const comment = {
			comment: {
				content: [],
				dateTime: "2026-09-15T00:00:00.000Z",
				user: { mail: "author@example.com", name: "Author" },
			},
			answers: [],
		} satisfies CommentBlock;
		const comments = new Map([["comment-id", comment]]);
		const deleted = new Map<string, CommentBlock>();
		(getEditorStore as jest.Mock).mockReturnValue({
			editor: { isDestroyed: false, storage: { comment: { comments, deleted } } },
		});

		const articlePropsRef = {
			current: { pathname: "/article", title: "Article", ref: { path: "article.md" } },
		} as never;
		const { result } = renderHook(() => useCommentCallbacks(articlePropsRef));

		await act(async () => {
			await result.current.onMarkDeleted("comment-id", []);
		});

		expect(deleteComment).not.toHaveBeenCalled();
		expect(deleteReviewItem).not.toHaveBeenCalled();
	});

	it("leaves the review panel alone for a comment that was just created", () => {
		const setIsOpen = jest.spyOn(useFloatingPanelStore.getState(), "setIsOpen");
		setIsOpen.mockClear();
		const comments = new Map<string, CommentBlock>();
		const deleted = new Map<string, CommentBlock>();
		(getEditorStore as jest.Mock).mockReturnValue({
			editor: { isDestroyed: false, storage: { comment: { comments, deleted } } },
		});

		const articlePropsRef = {
			current: { pathname: "/article", title: "Article", ref: { path: "article.md" } },
		} as never;
		const { result } = renderHook(() => useCommentCallbacks(articlePropsRef));

		act(() => {
			void result.current.onMarkAdded("fresh-id");
		});

		expect(setIsOpen).not.toHaveBeenCalled();
		expect(addReviewItem).not.toHaveBeenCalled();
	});
});
