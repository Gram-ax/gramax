import Path from "@core/FileProvider/Path/Path";
import { ItemType } from "@core/FileStructue/Item/ItemType";
import type { CommentBlock } from "@core-ui/CommentBlock";
import { CommentAdapter } from "./commentAdapter";

const baseItem = {
	type: ItemType.article,
	props: {},
	ref: { path: new Path("docs/section/article.md") },
};

function createContext(options?: {
	currentStorage?: string;
	commentById?: Record<string, CommentBlock>;
	newId?: string;
	userInfo?: { mail?: string; name?: string } | null;
}) {
	const currentStorage = options?.currentStorage ?? "";
	const commentById = options?.commentById ?? {};
	const newId = options?.newId ?? "new-id";
	const userInfo = options?.userInfo === undefined ? { mail: "agent@mail", name: "Agent User" } : options.userInfo;
	const getComment = jest.fn().mockImplementation(async (id: string) => commentById[id]);
	const getNewCommentId = jest.fn().mockReturnValue(newId);
	const saveComment = jest.fn();
	const deleteComment = jest.fn();
	const editParse = jest.fn().mockImplementation(async (content: string) => ({
		content: [{ type: "paragraph", content: [{ type: "text", text: content }] }],
	}));
	const render = jest
		.fn()
		.mockImplementation(async ({ content }: { content: Array<{ content?: Array<{ text: string }> }> }) => {
			const text = content?.[0]?.content?.[0]?.text ?? "";
			return text;
		});

	const context = {
		item: { ...baseItem, getContent: jest.fn().mockResolvedValue(currentStorage) },
		catalog: {
			props: { language: "ru" },
			customProviders: {
				commentProvider: {
					saveComment,
					deleteComment,
					getComment,
					getNewCommentId,
				},
			},
			repo: { storage: { getSourceName: jest.fn().mockResolvedValue("origin") } },
		},
		app: {
			rp: { getSourceUserInfo: jest.fn().mockReturnValue(userInfo) },
			parserContextFactory: {
				fromArticle: jest.fn().mockResolvedValue({
					parser: { editParse },
					formatter: { render },
				}),
			},
		},
		ctx: { user: { info: { mail: "agent@mail", name: "Agent User" } }, contentLanguage: "ru" },
		commands: {},
	} as never;

	return { adapter: new CommentAdapter(), context, getComment, getNewCommentId, saveComment, deleteComment };
}

describe("CommentAdapter", () => {
	test("expandToAgentView injects message tags for existing comments", async () => {
		const markdown = '<comment id="c1">selected text</comment>';
		const { adapter, context, getComment } = createContext({
			commentById: {
				c1: {
					comment: {
						dateTime: "2026-01-01T00:00:00.000Z",
						user: { mail: "author@mail", name: "Author Name" },
						content: [{ type: "paragraph", content: [{ type: "text", text: "Root message" }] }],
					},
					answers: [
						{
							dateTime: "2026-01-01T00:10:00.000Z",
							user: { mail: "reply@mail", name: "Reply Name" },
							content: [{ type: "paragraph", content: [{ type: "text", text: "Reply message" }] }],
						},
					],
				},
			},
		});

		const result = await adapter.expandToAgentView(markdown, context);

		expect(getComment).toHaveBeenCalledWith("c1", expect.anything(), expect.anything());
		expect(result).toContain("<message>Root message</message>");
		expect(result).toContain("<message>Reply message</message>");
		expect(result).not.toContain("author=");
		expect(result).not.toContain("mail=");
		expect(result).not.toContain("dateTime=");
		expect(result).toContain("selected text");
	});

	test("applyAgentViewToStorage assigns id for new comment and stores body", async () => {
		const markdown = "<comment>\n<message>Root</message>\n<message>Answer</message>\nselected text\n</comment>";
		const { adapter, context, getNewCommentId, saveComment, deleteComment } = createContext({
			currentStorage: "",
			newId: "generated-id",
		});

		const result = await adapter.applyAgentViewToStorage(markdown, context);

		expect(getNewCommentId).toHaveBeenCalled();
		expect(result).toBe('<comment id="generated-id">selected text</comment>');
		expect(saveComment).toHaveBeenCalledWith(
			"generated-id",
			expect.objectContaining({
				comment: expect.objectContaining({
					user: { mail: "agent@mail", name: "Agent User" },
					assistedByAgent: true,
				}),
				answers: expect.any(Array),
			}),
			expect.anything(),
			expect.anything(),
		);
		expect(deleteComment).not.toHaveBeenCalled();
	});

	test("applyAgentViewToStorage keeps inline anchor when comment has replies", async () => {
		const markdown =
			'<comment id="c1">\n<message>Root</message>\n<message>Answer</message>\nselected text\n</comment>';
		const { adapter, context } = createContext({ currentStorage: '<comment id="c1">old</comment>' });

		const result = await adapter.applyAgentViewToStorage(markdown, context);

		expect(result).toBe('<comment id="c1">selected text</comment>');
	});

	test("applyAgentViewToStorage writes a multiline block anchor as the body of a container", async () => {
		const table = "| a | b |\n|---|---|\n| 1 | 2 |";
		const markdown = `<comment id="c1">\n<message>Root</message>\n\n${table}\n\n</comment>`;
		const { adapter, context } = createContext({ currentStorage: '<comment id="c1">old</comment>' });

		const result = await adapter.applyAgentViewToStorage(markdown, context);

		expect(result).toBe('<comment id="c1">\n  | a | b |\n  |---|---|\n  | 1 | 2 |\n</comment>');
	});

	test("applyAgentViewToStorage keeps a block anchor read from the file as it was written", async () => {
		const storage =
			'<comment id="c1">\n  <note type="info">\n    текст\n\n    ```ts\n      код\n    ```\n  </note>\n</comment>';
		const markdown = storage.replace('<comment id="c1">', '<comment id="c1"><message>Root</message>\n');
		const { adapter, context } = createContext({ currentStorage: storage });

		const result = await adapter.applyAgentViewToStorage(markdown, context);

		expect(result).toBe(storage);
	});

	test("applyAgentViewToStorage deletes comments removed from markdown", async () => {
		const currentStorage = '<comment id="old-1">A</comment>\n<comment id="old-2">B</comment>';
		const markdown = '<comment id="old-1"><message>Keep</message>A</comment>';
		const { adapter, context, saveComment, deleteComment } = createContext({ currentStorage });

		await adapter.applyAgentViewToStorage(markdown, context);

		expect(saveComment).toHaveBeenCalledWith("old-1", expect.anything(), expect.anything(), expect.anything());
		expect(deleteComment).toHaveBeenCalledWith("old-2", expect.anything());
	});

	test("applyAgentViewToStorage preserves existing metadata and adds new reply metadata from context", async () => {
		const currentStorage = '<comment id="old-1">A</comment>';
		const { adapter, context, saveComment } = createContext({
			currentStorage,
			commentById: {
				"old-1": {
					comment: {
						dateTime: "2026-01-01T00:00:00.000Z",
						user: { mail: "author@mail", name: "Author Name" },
						content: [{ type: "paragraph", content: [{ type: "text", text: "Before" }] }],
					},
					answers: [],
				},
			},
		});
		const markdown =
			'<comment id="old-1">\n<message author="fake" mail="fake@mail" dateTime="1999-01-01">Edited root</message>\n<message author="fake2" mail="fake2@mail" dateTime="1999-01-02">New reply</message>\nA\n</comment>';

		await adapter.applyAgentViewToStorage(markdown, context);

		const payload = saveComment.mock.calls[0][1] as CommentBlock;
		expect(payload.comment.user).toEqual({ mail: "author@mail", name: "Author Name" });
		expect(payload.comment.dateTime).toBe("2026-01-01T00:00:00.000Z");
		expect(payload.comment.assistedByAgent).toBeUndefined();
		expect(payload.answers?.[0]?.user).toEqual({ mail: "agent@mail", name: "Agent User" });
		expect(payload.answers?.[0]?.dateTime).toEqual(expect.any(String));
		expect(payload.answers?.[0]?.assistedByAgent).toBe(true);
	});

	test("applyAgentViewToStorage deletes all comments when no tags remain", async () => {
		const currentStorage = '<comment id="old-1">A</comment>\n<comment id="old-2">B</comment>';
		const { adapter, context, deleteComment } = createContext({ currentStorage });

		const result = await adapter.applyAgentViewToStorage("plain markdown", context);

		expect(result).toBe("plain markdown");
		expect(deleteComment).toHaveBeenCalledWith("old-1", expect.anything());
		expect(deleteComment).toHaveBeenCalledWith("old-2", expect.anything());
	});

	test("applyAgentViewToStorage fails to create comment when user is not logged in", async () => {
		const markdown = "<comment>\n<message>Root</message>\nselected text\n</comment>";
		const { adapter, context } = createContext({ currentStorage: "", userInfo: null });

		await expect(adapter.applyAgentViewToStorage(markdown, context)).rejects.toThrow(
			"Cannot modify comments: user is not logged in",
		);
	});

	test("applyAgentViewToStorage fails to delete other users comments", async () => {
		const currentStorage = '<comment id="old-1">A</comment>';
		const { adapter, context, deleteComment } = createContext({
			currentStorage,
			commentById: {
				"old-1": {
					comment: {
						dateTime: "2026-01-01T00:00:00.000Z",
						user: { mail: "author@mail", name: "Author Name" },
						content: [{ type: "paragraph", content: [{ type: "text", text: "Before" }] }],
					},
					answers: [],
				},
			},
		});

		await expect(adapter.applyAgentViewToStorage("plain markdown", context)).rejects.toThrow(
			"Cannot edit comments of other users",
		);
		expect(deleteComment).not.toHaveBeenCalled();
	});

	test("applyAgentViewToStorage marks new root and reply as assistedByAgent", async () => {
		const markdown = "<comment>\n<message>Root</message>\n<message>Answer</message>\nselected text\n</comment>";
		const { adapter, context, saveComment } = createContext({ currentStorage: "" });

		await adapter.applyAgentViewToStorage(markdown, context);

		const payload = saveComment.mock.calls[0][1] as CommentBlock;
		expect(payload.comment.assistedByAgent).toBe(true);
		expect(payload.answers?.[0]?.assistedByAgent).toBe(true);
	});

	test("applyAgentViewToStorage skips saveComment when messages are unchanged", async () => {
		const currentStorage = '<comment id="old-1">A</comment>';
		const { adapter, context, saveComment } = createContext({
			currentStorage,
			userInfo: null,
			commentById: {
				"old-1": {
					comment: {
						dateTime: "2026-01-01T00:00:00.000Z",
						user: { mail: "author@mail", name: "Author Name" },
						content: [{ type: "paragraph", content: [{ type: "text", text: "Before" }] }],
					},
					answers: [],
				},
			},
		});
		const markdown = '<comment id="old-1">\n<message>Before</message>\nupdated anchor\n</comment>';

		const result = await adapter.applyAgentViewToStorage(markdown, context);

		expect(saveComment).not.toHaveBeenCalled();
		expect(result).toContain('id="old-1"');
		expect(result).toContain("updated anchor");
		expect(result).not.toContain("<message>");
	});

	test("applyAgentViewToStorage marks edited own messages as assistedByAgent", async () => {
		const currentStorage = '<comment id="old-1">A</comment>';
		const { adapter, context, saveComment } = createContext({
			currentStorage,
			commentById: {
				"old-1": {
					comment: {
						dateTime: "2026-01-01T00:00:00.000Z",
						user: { mail: "agent@mail", name: "Agent User" },
						content: [{ type: "paragraph", content: [{ type: "text", text: "Before" }] }],
					},
					answers: [],
				},
			},
		});
		const markdown = '<comment id="old-1">\n<message>After</message>\nA\n</comment>';

		await adapter.applyAgentViewToStorage(markdown, context);

		const payload = saveComment.mock.calls[0][1] as CommentBlock;
		expect(payload.comment.assistedByAgent).toBe(true);
	});
});
