import type { DiscussionThread } from "@ext/enterprise/feedback/types";
import { countComments, orderThreads } from "./discussion";

const comment = (
	id: string,
	createdAt: string,
	extra: Partial<DiscussionThread["comment"]> = {},
): DiscussionThread["comment"] => ({
	id,
	deleted: false,
	authorName: "Maria",
	authorKey: "abcd1234",
	content: [],
	quote: null,
	createdAt,
	editedAt: null,
	canEdit: false,
	canDelete: false,
	replyTo: null,
	...extra,
});

describe("orderThreads", () => {
	test("puts the newest thread first and keeps the replies in the order they were written", () => {
		const threads: DiscussionThread[] = [
			{
				processed: null,
				processedAt: null,
				processedBy: null,
				comment: comment("1", "2026-10-26T10:00:00Z"),
				replies: [comment("4", "2026-10-26T12:00:00Z"), comment("3", "2026-10-26T11:00:00Z")],
			},
			{
				processed: null,
				processedAt: null,
				processedBy: null,
				comment: comment("2", "2026-10-26T13:00:00Z"),
				replies: [],
			},
		];

		const ordered = orderThreads(threads);

		expect(ordered.map((thread) => thread.comment.id)).toEqual(["2", "1"]);
		expect(ordered[1].replies.map((reply) => reply.id)).toEqual(["3", "4"]);
	});

	test("does not change what it was given", () => {
		const threads: DiscussionThread[] = [
			{
				processed: null,
				processedAt: null,
				processedBy: null,
				comment: comment("1", "2026-10-26T10:00:00Z"),
				replies: [],
			},
			{
				processed: null,
				processedAt: null,
				processedBy: null,
				comment: comment("2", "2026-10-26T13:00:00Z"),
				replies: [],
			},
		];

		orderThreads(threads);

		expect(threads.map((thread) => thread.comment.id)).toEqual(["1", "2"]);
	});
});

describe("countComments", () => {
	test("counts live comments and replies, and leaves the stubs out", () => {
		const threads: DiscussionThread[] = [
			{
				processed: null,
				processedAt: null,
				processedBy: null,
				comment: comment("1", "2026-10-26T10:00:00Z"),
				replies: [comment("3", "2026-10-26T11:00:00Z")],
			},
			{
				processed: null,
				processedAt: null,
				processedBy: null,
				comment: comment("2", "2026-10-26T10:30:00Z", { deleted: true }),
				replies: [comment("4", "2026-10-26T11:30:00Z"), comment("5", "2026-10-26T11:40:00Z")],
			},
		];

		expect(countComments(threads)).toBe(4);
		expect(countComments([])).toBe(0);
	});
});
