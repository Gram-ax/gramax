import Path from "@core/FileProvider/Path/Path";
import type { GesThread } from "@ext/enterprise/feedback/types";
import addComment from "./add";
import deleteComment from "./delete";
import editComment from "./edit";
import listComments from "./list";

const mockApi = {
	listComments: jest.fn(),
	addComment: jest.fn(),
	editComment: jest.fn(),
	deleteComment: jest.fn(),
};
const mockToken = jest.fn();
const mockResourceId = jest.fn();
const mockMarkdown = {
	write: jest.fn(async (content: { content?: { text?: string }[] }[]) => `md:${content[0]?.content?.[0]?.text}`),
	read: jest.fn(async (text: string) => [{ type: "paragraph", content: [{ type: "text", text }] }]),
};

jest.mock("@ext/enterprise/feedback/FeedbackApi", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: jest.fn().mockImplementation(() => mockApi),
}));
jest.mock("@ext/enterprise/utils/getGesUserToken", () => ({ getGesUserToken: () => mockToken() }));
jest.mock("@ext/enterprise/notifications/logic/catalogResourceId", () => ({
	catalogResourceId: () => mockResourceId(),
}));
jest.mock("@ext/article/utils/getArticleBreadcrumbs", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: async () => [{ title: "Guide", url: "/docs/guide" }],
}));
jest.mock("@ext/enterprise/feedback/logic/commentMarkdown", () => ({ commentMarkdown: () => mockMarkdown }));
const mockServerMode = jest.fn(() => true);
jest.mock("@app/resolveModule/env", () => ({
	...jest.requireActual("@app/resolveModule/env"),
	isServerMode: () => mockServerMode(),
}));

type Setup = {
	enterprise?: { gesUrl?: string; modules?: { feedback?: boolean } } | null;
	catalogProps?: Record<string, unknown>;
};

const ARTICLE = { logicPath: "docs/guide/start", ref: { path: "guide/start.md" }, getTitle: () => "Start" };

const bind = (command: object, { enterprise, catalogProps = {} }: Setup = {}) => {
	const catalog = {
		name: "docs",
		props: catalogProps,
		findItemByItemPath: () => ARTICLE,
		deref: { relativeLogicPath: (logicPath: string) => logicPath.replace("docs/", "") },
		getRepositoryRelativePath: () => ({ value: "docs/guide/start.md" }),
	};
	const workspace = {
		config: async () => ({
			enterprise: enterprise === undefined ? { gesUrl: "https://ges", modules: { feedback: true } } : enterprise,
		}),
		getCatalog: async () => catalog,
		path: () => "workspace",
	};
	Reflect.set(command, "_app", {
		wm: { current: () => workspace },
		rp: { getSourceDatas: () => [] },
		conf: { basePath: { value: "/help" } },
	});
};

const base = {
	ctx: { domain: "https://portal.bank.ru" } as never,
	catalogName: "docs",
	articlePath: new Path("guide/start.md"),
};
const ARTICLE_FOR_GES = {
	catalog: "docs",
	article: "guide/start",
	title: "Start",
	file: "docs/guide/start.md",
	catalogTitle: "docs",
	titlePath: ["Guide"],
	portalUrl: "https://portal.bank.ru/help",
};
const ME = { name: "Maria", color: "abcd1234" };
const doc = [{ type: "paragraph", content: [{ type: "text", text: "hi" }] }];
const paragraph = (text: string) => [{ type: "paragraph", content: [{ type: "text", text }] }];

const message = (id: string, text: string) => ({
	id,
	author: { name: `author ${id}`, color: `c${id}` },
	text,
	quote: null,
	createdAt: "2026-10-27T10:00:00Z",
	editedAt: null,
	canEdit: false,
	canDelete: false,
});

beforeEach(() => {
	jest.clearAllMocks();
	mockToken.mockReturnValue("reader-token");
	mockResourceId.mockResolvedValue("bank/docs");
	mockApi.listComments.mockResolvedValue({ threads: [], me: ME });
	mockApi.addComment.mockResolvedValue({ success: true });
	mockApi.editComment.mockResolvedValue({ success: true });
	mockApi.deleteComment.mockResolvedValue({ success: true });
});

describe("enterprise/feedback/comments/list", () => {
	test("asks GES by the catalog name and the article path, reads the markdown of each message and names the reader", async () => {
		bind(listComments);
		const quote = { text: "8,5%", before: "ставка ", after: " годовых" };
		const thread: GesThread = {
			...message("1", "**main**"),
			quote,
			deleted: false,
			processed: null,
			processedAt: null,
			processedBy: null,
			replies: [
				{ ...message("2", "first"), replyTo: null },
				{ ...message("3", "second"), replyTo: "2" },
				{ ...message("4", "third"), replyTo: "99" },
			],
		};
		mockApi.listComments.mockResolvedValue({ threads: [thread], me: ME, canMark: true });

		const state = await listComments.do(base);

		expect(mockApi.listComments).toHaveBeenCalledWith(ARTICLE_FOR_GES);
		expect(state).toEqual({
			kind: "ready",
			me: { name: "Maria", authorKey: "abcd1234" },
			canMark: true,
			threads: [
				{
					processed: null,
					processedAt: null,
					processedBy: null,
					comment: expect.objectContaining({
						id: "1",
						authorName: "author 1",
						authorKey: "c1",
						content: paragraph("**main**"),
						quote,
						deleted: false,
						replyTo: null,
					}),
					replies: [
						expect.objectContaining({ id: "2", replyTo: null }),
						expect.objectContaining({
							id: "3",
							replyTo: { id: "2", authorName: "author 2", text: "first", deleted: false },
						}),
						expect.objectContaining({
							id: "4",
							replyTo: { id: "99", authorName: "", text: "", deleted: true },
						}),
					],
				},
			],
		});
	});

	test.each([
		["no GES", { enterprise: { modules: { feedback: true } } }],
		["the module off", { enterprise: { gesUrl: "https://ges", modules: { feedback: false } } }],
		["a version page", { catalogProps: { resolvedVersion: { name: "v1" } } }],
		["the catalog turning the comments off", { catalogProps: { portal: { comments: false } } }],
	] as [string, Setup][])("is off with %s, and GES is not asked", async (_, setup) => {
		bind(listComments, setup);

		await expect(listComments.do(base)).resolves.toEqual({ kind: "off" });
		expect(mockApi.listComments).not.toHaveBeenCalled();
	});

	test("keeps the rating switch from turning the comments off", async () => {
		bind(listComments, { catalogProps: { portal: { rating: false } } });

		await expect(listComments.do(base)).resolves.toMatchObject({ kind: "ready" });
	});

	test("answers guest without a reader token", async () => {
		bind(listComments);
		mockToken.mockReturnValue(undefined);

		await expect(listComments.do(base)).resolves.toEqual({ kind: "guest" });
		expect(mockApi.listComments).not.toHaveBeenCalled();
	});

	test("is off when GES refuses or does not answer", async () => {
		bind(listComments);
		mockApi.listComments.mockResolvedValueOnce(null);
		await expect(listComments.do(base)).resolves.toEqual({ kind: "off" });

		mockApi.listComments.mockRejectedValueOnce(new Error("timeout"));
		await expect(listComments.do(base)).resolves.toEqual({ kind: "off" });
	});
});

describe("enterprise/feedback/comments/add", () => {
	test("hands GES the article as the server knows it and the comment as markdown", async () => {
		bind(addComment);

		await expect(addComment.do({ ...base, body: { content: doc, parentId: "7", replyTo: "9" } })).resolves.toEqual({
			success: true,
		});

		expect(mockMarkdown.write).toHaveBeenCalledWith(doc);
		expect(mockApi.addComment).toHaveBeenCalledWith(ARTICLE_FOR_GES, {
			text: "md:hi",
			quote: undefined,
			parentId: "7",
			replyTo: "9",
		});
	});

	test("ignores what a reader adds to the body besides the comment", async () => {
		bind(addComment);

		await addComment.do({
			...base,
			body: {
				content: doc,
				catalog: "other",
				article: "x",
				file: "secret.md",
				authorMail: "a@b",
			} as never,
		});

		expect(mockApi.addComment).toHaveBeenCalledWith(ARTICLE_FOR_GES, {
			text: "md:hi",
			quote: undefined,
			parentId: undefined,
			replyTo: undefined,
		});
	});

	test("hands GES the quote", async () => {
		bind(addComment);
		const quote = { text: "порт 8080", before: "слушает ", after: " и ждёт" };

		await addComment.do({ ...base, body: { content: doc, quote } });

		expect(mockApi.addComment).toHaveBeenCalledWith(ARTICLE_FOR_GES, expect.objectContaining({ quote }));
	});

	test.each([
		["no content", {}],
		["content that is not a list", { content: "text" }],
	])("sends nothing for %s", async (_, body) => {
		bind(addComment);

		await expect(addComment.do({ ...base, body: body as never })).resolves.toEqual({ success: false });
		expect(mockApi.addComment).not.toHaveBeenCalled();
	});

	test("sends nothing for a guest, with the comments off, or on a version page", async () => {
		bind(addComment);
		mockToken.mockReturnValue(undefined);
		await expect(addComment.do({ ...base, body: { content: doc } })).resolves.toEqual({ success: false });

		mockToken.mockReturnValue("reader-token");
		bind(addComment, { catalogProps: { portal: { comments: false } } });
		await expect(addComment.do({ ...base, body: { content: doc } })).resolves.toEqual({ success: false });

		bind(addComment, { catalogProps: { resolvedVersion: { name: "v1" } } });
		await expect(addComment.do({ ...base, body: { content: doc } })).resolves.toEqual({ success: false });

		expect(mockApi.addComment).not.toHaveBeenCalled();
	});

	test("answers failed instead of throwing when GES is unreachable", async () => {
		bind(addComment);
		mockApi.addComment.mockRejectedValue(new Error("fetch failed"));

		await expect(addComment.do({ ...base, body: { content: doc } })).resolves.toEqual({ success: false });
	});
});

describe("enterprise/feedback/comments/edit and delete", () => {
	test("edits the comment by id", async () => {
		bind(editComment);

		await expect(editComment.do({ ...base, body: { id: "5", content: doc } })).resolves.toEqual({ success: true });
		expect(mockApi.editComment).toHaveBeenCalledWith("5", "md:hi");
	});

	test("deletes the comment by id", async () => {
		bind(deleteComment);

		await expect(deleteComment.do({ ...base, id: "5" })).resolves.toEqual({ success: true });
		expect(mockApi.deleteComment).toHaveBeenCalledWith("5");
	});

	test.each([
		["an id that is not a string", { id: 5, content: doc }],
		["content that is not a list", { id: "5", content: {} }],
	])("sends no edit for %s", async (_, body) => {
		bind(editComment);

		await expect(editComment.do({ ...base, body })).resolves.toEqual({ success: false });
		expect(mockApi.editComment).not.toHaveBeenCalled();
	});

	test("sends no delete for an id that is not a string, nor for a guest", async () => {
		bind(deleteComment);
		await expect(deleteComment.do({ ...base, id: 5 })).resolves.toEqual({ success: false });

		mockToken.mockReturnValue(undefined);
		await expect(deleteComment.do({ ...base, id: "5" })).resolves.toEqual({ success: false });
		expect(mockApi.deleteComment).not.toHaveBeenCalled();
	});

	test("answers failed instead of throwing when GES is unreachable", async () => {
		bind(deleteComment);
		mockApi.deleteComment.mockRejectedValue(new Error("fetch failed"));

		await expect(deleteComment.do({ ...base, id: "5" })).resolves.toEqual({ success: false });
	});
});

describe("the address of the portal GES links the article from", () => {
	test("goes from the portal and from no editor, whose own address would replace it", async () => {
		bind(listComments);

		await listComments.do(base);
		mockServerMode.mockReturnValueOnce(false);
		await listComments.do(base);

		expect(mockApi.listComments.mock.calls[0][0]).toEqual(ARTICLE_FOR_GES);
		const { portalUrl: _, ...fromEditor } = ARTICLE_FOR_GES;
		expect(mockApi.listComments.mock.calls[1][0]).toEqual(fromEditor);
	});
});
