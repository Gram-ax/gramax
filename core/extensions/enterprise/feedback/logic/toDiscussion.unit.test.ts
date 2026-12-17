import type { GesThread } from "@ext/enterprise/feedback/types";
import { toDiscussion } from "./toDiscussion";

const message = (id: string, name: string, text: string) => ({
	id,
	author: { name, color: "abcd1234" },
	text,
	quote: null,
	createdAt: "2026-11-26T10:00:00.000Z",
	editedAt: null,
	canEdit: false,
	canDelete: false,
});
const read = async (text: string) => [{ type: "paragraph", content: [{ type: "text", text }] }];

describe("toDiscussion", () => {
	test("quotes the main comment over an answer to it, as it quotes a reply over an answer to a reply", async () => {
		const thread = {
			...message("1", "Maria", "Where is the rate?"),
			deleted: false,
			processed: null,
			replies: [
				{ ...message("2", "Oleg", "In the table"), replyTo: "1" },
				{ ...message("3", "Maria", "Thanks"), replyTo: "2" },
			],
		} as GesThread;

		const [{ replies }] = await toDiscussion([thread], read);

		expect(replies[0].replyTo).toEqual({
			id: "1",
			authorName: "Maria",
			text: "Where is the rate?",
			deleted: false,
		});
		expect(replies[1].replyTo).toEqual({ id: "2", authorName: "Oleg", text: "In the table", deleted: false });
	});
});
