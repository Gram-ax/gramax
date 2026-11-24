import { createChatSearchIndex } from "@ext/agent/components/search/chatSearchIndex";
import type { ChatSearchResult } from "@ext/agent/components/search/chatSearchResults";
import type { SessionStatePayload } from "@ext/agent/components/types/chat";

const userMessage = (ts: number, content: string) => ({ type: "user_message", turnId: "t", ts, content }) as const;

const assistantMessage = (ts: number, content: string) =>
	({ type: "assistant_message", turnId: "t", ts, content, contentPreview: content }) as const;

const session = (id: string, title: string, events: SessionStatePayload["events"]): SessionStatePayload => ({
	id,
	title,
	events,
});

const highlights = (result: ChatSearchResult) => [
	...(result.titleMarks ?? []),
	...result.fragments.flatMap((fragment) => fragment.marks),
];

const highlightedWords = (result: ChatSearchResult) =>
	highlights(result)
		.filter((mark) => mark.type === "highlight")
		.map((mark) => mark.text);

const branchChat = session("branch", "Untitled", [
	userMessage(1, "Как создать новую ветку в git и переключиться на неё"),
]);

describe("createChatSearchIndex", () => {
	it("finds another word form and highlights the word as written", async () => {
		const index = await createChatSearchIndex([branchChat]);

		const [result] = await index.search("ветки");

		expect(result.id).toBe("branch");
		expect(highlightedWords(result)).toContain("ветку");
	});

	it("highlights every word of a multi-word query", async () => {
		const index = await createChatSearchIndex([branchChat]);

		const [result] = await index.search("ветки git");

		expect(highlightedWords(result)).toEqual(expect.arrayContaining(["ветку", "git"]));
	});

	it("matches the last word as a prefix while typing", async () => {
		const index = await createChatSearchIndex([branchChat]);

		const [result] = await index.search("переключ");

		expect(result.id).toBe("branch");
	});

	it("retries the query in the other keyboard layout", async () => {
		const index = await createChatSearchIndex([branchChat]);

		const [result] = await index.search("dtnre");

		expect(result.id).toBe("branch");
	});

	it("addresses each found message by its ts and the ts of its turn", async () => {
		const index = await createChatSearchIndex([
			session("a", "Chat", [
				userMessage(10, "first question"),
				assistantMessage(20, "answer about lfs"),
				userMessage(30, "lfs again"),
			]),
		]);

		const [result] = await index.search("lfs");

		expect(result.fragments.map(({ ts, turnTs, kind }) => ({ ts, turnTs, kind }))).toEqual([
			{ ts: 20, turnTs: 10, kind: "assistant" },
			{ ts: 30, turnTs: 30, kind: "user" },
		]);
	});

	it("ranks a chat whose title matches above one that only mentions the word in a message", async () => {
		const index = await createChatSearchIndex([
			session("message", "Chat", [userMessage(2, "what is lfs")]),
			session("title", "lfs setup", [userMessage(1, "hi")]),
		]);

		const results = await index.search("lfs");

		expect(results.map((result) => result.id)).toEqual(["title", "message"]);
	});

	it("skips sessions that have no user message", async () => {
		const index = await createChatSearchIndex([
			session("draft", "hi there", []),
			session("real", "hi there", [userMessage(1, "hello")]),
		]);

		const results = await index.search("there");

		expect(results.map((result) => result.id)).toEqual(["real"]);
	});
});
