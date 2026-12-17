import type { DiscussionThread } from "@ext/enterprise/feedback/types";

export const orderThreads = (threads: DiscussionThread[]): DiscussionThread[] =>
	[...threads]
		.sort((a, b) => b.comment.createdAt.localeCompare(a.comment.createdAt))
		.map((thread) => ({
			...thread,
			replies: [...thread.replies].sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
		}));

/** What the portal's heading counts: every live comment, replies among them; a deleted main comment is not one. */
export const countComments = (threads: DiscussionThread[]): number =>
	threads.reduce((sum, { comment, replies }) => sum + (comment.deleted ? 0 : 1) + replies.length, 0);

/** The discussions still to process for someone who marks them; every discussion for a reader who cannot. */
export const unprocessed = (threads: DiscussionThread[]): DiscussionThread[] =>
	threads.filter((thread) => thread.processed !== true);
