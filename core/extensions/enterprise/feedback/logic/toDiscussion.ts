import { commentText } from "@ext/enterprise/feedback/logic/commentMarkup";
import type { DiscussionComment, DiscussionThread, GesMessage, GesThread } from "@ext/enterprise/feedback/types";
import type { JSONContent } from "@tiptap/core";

/** Turns the markdown of a comment into the content of the comment editor. */
export type ReadComment = (text: string) => Promise<JSONContent[]>;

const toComment = async (
	{ id, author, text, quote, createdAt, editedAt, canEdit, canDelete }: GesMessage,
	read: ReadComment,
): Promise<Omit<DiscussionComment, "replyTo">> => ({
	id,
	authorName: author.name,
	authorKey: author.color,
	content: await read(text),
	quote,
	createdAt,
	editedAt,
	canEdit,
	canDelete,
});

/** The message an answer quotes: the main comment or another reply of the thread. */
const replyTarget = (
	id: string | null,
	messages: Omit<DiscussionComment, "replyTo">[],
): DiscussionComment["replyTo"] => {
	if (id === null) return null;
	const target = messages.find((message) => message.id === id);
	return target
		? { id, authorName: target.authorName, text: commentText(target.content), deleted: false }
		: { id, authorName: "", text: "", deleted: true };
};

const toThread = async (thread: GesThread, read: ReadComment): Promise<DiscussionThread> => {
	const replies = await Promise.all(thread.replies.map((reply) => toComment(reply, read)));
	const comment = await toComment(thread, read);
	// A deleted main comment is quoted as deleted, as a deleted reply is.
	const quotable = thread.deleted ? replies : [comment, ...replies];
	return {
		comment: { ...comment, deleted: thread.deleted, replyTo: null },
		processed: thread.processed,
		processedAt: thread.processedAt,
		processedBy: thread.processedBy,
		replies: replies.map((reply, index) => ({
			...reply,
			replyTo: replyTarget(thread.replies[index].replyTo, quotable),
		})),
	};
};

export const toDiscussion = (threads: GesThread[], read: ReadComment): Promise<DiscussionThread[]> =>
	Promise.all(threads.map((thread) => toThread(thread, read)));
