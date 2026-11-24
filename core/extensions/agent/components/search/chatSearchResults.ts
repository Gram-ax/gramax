import type { SessionStatePayload } from "@ext/agent/components/types/chat";
import type { AgentEvent } from "@ext/agent/core/events";
import { trimAroundHighlights } from "@ext/serach/modulith/utils/trimAroundHighlights";
import type { SearchResultMarkItem } from "@ext/serach/Searcher";
import type { ArticleItem } from "@ics/article-search/article";
import type { IndexingArticle } from "@ics/article-search/data/index";
import type { SearcherSearchResult } from "@ics/article-search/search";

const FRAGMENT_CONTEXT = 40;
const MAX_FRAGMENTS = 3;

export type ChatSearchFragmentKind = "user" | "assistant";

export type ChatMessageChunkMetadata = {
	ts: number;
	turnTs: number;
	kind: ChatSearchFragmentKind;
};

export type ChatSearchFragment = ChatMessageChunkMetadata & {
	marks: SearchResultMarkItem[];
};

export type ChatSearchResult = {
	id: string;
	title: string;
	titleMarks: SearchResultMarkItem[] | null;
	createdAt: number;
	fragments: ChatSearchFragment[];
};

type MessageSource = ChatMessageChunkMetadata & { text: string };

const getMessageSources = (events: AgentEvent[]): MessageSource[] => {
	const sources: MessageSource[] = [];
	let turnTs = 0;

	for (const event of events) {
		if (event.type === "user_message") {
			turnTs = event.ts;
			sources.push({ ts: event.ts, turnTs, kind: "user", text: event.content });
		} else if (event.type === "assistant_message") {
			sources.push({ ts: event.ts, turnTs, kind: "assistant", text: event.contentPreview ?? event.content });
		}
	}

	return sources.filter((source) => source.text.length > 0);
};

const getEvents = (session: SessionStatePayload): AgentEvent[] => session.events ?? [];

const hasHighlight = (marks: SearchResultMarkItem[]) => marks.some((mark) => mark.type === "highlight");

export const buildChatSearchArticle = (session: SessionStatePayload): IndexingArticle | null => {
	const events = getEvents(session);
	if (!session.id || !events.some((event) => event.type === "user_message")) return null;

	const rootId = session.id;
	const entries: ArticleItem<ChatMessageChunkMetadata>[] = [
		{ id: rootId, order: 0, isTitle: true, text: session.title ?? "" },
	];

	for (const { text, ...metadata } of getMessageSources(events)) {
		const order = entries.length;
		entries.push({ id: `${rootId}:${order}`, parentId: rootId, order, isTitle: true, text, metadata });
	}

	return { id: rootId, items: { rootId, ids: new Set(entries.map((entry) => entry.id)), entries } };
};

export const toChatSearchResult = (
	result: SearcherSearchResult<ChatMessageChunkMetadata>,
	session: SessionStatePayload,
): ChatSearchResult => {
	const fragments = result.items.flatMap<ChatSearchFragment>((item) => {
		if (item.type !== "block" || !item.metadata || !hasHighlight(item.title)) return [];
		return [{ ...item.metadata, marks: trimAroundHighlights(item.title, FRAGMENT_CONTEXT) }];
	});

	return {
		id: result.articleId,
		title: session.title ?? "",
		titleMarks: hasHighlight(result.title) ? result.title : null,
		createdAt: getEvents(session)[0]?.ts ?? 0,
		fragments: fragments.slice(0, MAX_FRAGMENTS),
	};
};
