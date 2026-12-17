import type { StoredAttachment } from "@ext/agent/core/attachmentStore";
import type { RestoredAgentMessage } from "@ext/agent/core/session";
import type { AgentDraftType } from "../types/chat";
import { mergeRestoredIntoDraft } from "./mergeRestoredIntoDraft";

const file = (name: string): StoredAttachment => ({
	originalFilename: name,
	storagePath: `attachments/${name}`,
	size: 1,
	mime: "text/plain",
});

const emptyDraft: AgentDraftType = { text: "", skill: null, attachments: [], quote: null };

const queued = (text: string, extra: Partial<RestoredAgentMessage> = {}): RestoredAgentMessage => ({
	text,
	attachments: [],
	...extra,
});

describe("mergeRestoredIntoDraft", () => {
	test("puts the queued texts in order before the draft, separated by a blank line", () => {
		const merged = mergeRestoredIntoDraft([queued("first"), queued("second")], { ...emptyDraft, text: "typing" });

		expect(merged.text).toBe("first\n\nsecond\n\ntyping");
	});

	test("skips an empty draft instead of leaving a trailing blank line", () => {
		expect(mergeRestoredIntoDraft([queued("first")], emptyDraft).text).toBe("first");
	});

	test("concatenates attachments, queued ones first", () => {
		const merged = mergeRestoredIntoDraft(
			[queued("a", { attachments: [file("a.txt")] }), queued("b", { attachments: [file("b.txt")] })],
			{ ...emptyDraft, attachments: [file("c.txt")] },
		);

		expect(merged.attachments.map((attachment) => attachment.originalFilename)).toEqual([
			"a.txt",
			"b.txt",
			"c.txt",
		]);
	});

	test("keeps the quote and skill of the draft when it has them", () => {
		const draft: AgentDraftType = {
			...emptyDraft,
			quote: { text: "draft quote" },
			skill: { name: "draft-skill" },
		};

		const merged = mergeRestoredIntoDraft(
			[queued("a", { quote: { text: "queued quote" }, useSkill: "queued" })],
			draft,
		);

		expect(merged.quote).toEqual({ text: "draft quote" });
		expect(merged.skill).toEqual({ name: "draft-skill" });
	});

	test("takes the quote and skill of the first queued message when the draft has none", () => {
		const merged = mergeRestoredIntoDraft(
			[
				queued("a", { quote: { text: "first quote" }, useSkill: "first", useSkillWorkspaceId: "ws" }),
				queued("b", { quote: { text: "second quote" }, useSkill: "second" }),
			],
			emptyDraft,
		);

		expect(merged.quote).toEqual({ text: "first quote" });
		expect(merged.skill).toEqual({ name: "first", workspaceId: "ws" });
	});

	test("leaves the draft untouched when nothing was queued", () => {
		expect(mergeRestoredIntoDraft([], { ...emptyDraft, text: "typing" })).toEqual({
			...emptyDraft,
			text: "typing",
		});
	});
});
